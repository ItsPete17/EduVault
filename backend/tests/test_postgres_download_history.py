from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import DownloadHistorySort, ReviewDecision, UserRole
from app.db.base import Base
from app.models.user import User
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.repositories.download_history import SQLAlchemyDownloadHistoryRepository
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.resource_file import SQLAlchemyResourceFileRepository
from app.repositories.review import SQLAlchemyReviewRepository
from app.repositories.user import SQLAlchemyUserRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.schemas.download_history import DownloadHistoryQuery
from app.schemas.resource import ResourceCreate
from app.schemas.review import ReviewRequest
from app.services.catalog import CatalogService
from app.services.download_history import DownloadHistoryService
from app.services.resource import ResourceService
from app.services.resource_file import ResourceFileService
from app.services.review import ReviewService
from app.services.storage import LocalStorageService


TEST_DATABASE_URL = settings.test_database_url
pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(
        not TEST_DATABASE_URL,
        reason="Set TEST_DATABASE_URL to a dedicated PostgreSQL test database",
    ),
]


def test_postgres_download_history_preview_and_deletion_lifecycle(
    tmp_path: Path,
) -> None:
    assert TEST_DATABASE_URL is not None
    test_url = make_url(TEST_DATABASE_URL)
    development_url = make_url(settings.database_url)
    if test_url.get_backend_name() != "postgresql":
        pytest.fail("TEST_DATABASE_URL must use PostgreSQL")
    if test_url.render_as_string(hide_password=False) == development_url.render_as_string(
        hide_password=False
    ):
        pytest.fail("TEST_DATABASE_URL must not match DATABASE_URL")
    if "test" not in (test_url.database or "").casefold():
        pytest.fail("The dedicated test database name must contain 'test'")

    suffix = uuid4().hex[:8]
    engine = create_engine(TEST_DATABASE_URL)
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            Base.metadata.create_all(connection)
            with Session(connection, expire_on_commit=False) as db:
                users = SQLAlchemyUserRepository(db)
                lecturer = users.create(
                    User(
                        full_name="History Lecturer",
                        email=f"history-lecturer-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.LECTURER,
                        is_active=True,
                    )
                )
                admin = users.create(
                    User(
                        full_name="History Administrator",
                        email=f"history-admin-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.ADMIN,
                        is_active=True,
                    )
                )
                student = users.create(
                    User(
                        full_name="History Student",
                        email=f"history-student-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.STUDENT,
                        is_active=True,
                    )
                )

                catalog_repo = SQLAlchemyCatalogRepository(db)
                catalog = CatalogService(catalog_repo)
                category = catalog.create_category(CategoryCreate(name=f"History {suffix}"))
                subject = catalog.create_subject(
                    SubjectCreate(
                        name=f"History Workflow {suffix}",
                        code=f"H{suffix.upper()}",
                    )
                )
                resource_repo = SQLAlchemyResourceRepository(db)
                resources = ResourceService(resource_repo, catalog_repo)
                resource = resources.create(
                    lecturer,
                    ResourceCreate(
                        title="Persistent download history guide",
                        description="Exercises the real PostgreSQL history lifecycle.",
                        category_id=category.id,
                        subject_id=subject.id,
                    ),
                )

                file_repo = SQLAlchemyResourceFileRepository(db)
                storage = LocalStorageService(tmp_path / "private-storage")
                files = ResourceFileService(
                    resource_repo,
                    file_repo,
                    storage,
                    max_upload_size_bytes=1024 * 1024,
                    max_upload_size_mb=1,
                )
                attachment = files.upload(
                    lecturer,
                    resource.id,
                    BytesIO(b"%PDF-1.7\ndownload history\n%%EOF"),
                    "history-guide.pdf",
                    "application/pdf",
                )
                reviews = ReviewService(
                    resource_repo,
                    file_repo,
                    SQLAlchemyReviewRepository(db),
                )
                reviews.review(
                    admin,
                    resource.id,
                    ReviewRequest(decision=ReviewDecision.APPROVED),
                )

                history = DownloadHistoryService(SQLAlchemyDownloadHistoryRepository(db))
                first_download = files.open_download(student, resource.id, attachment.id)
                try:
                    assert first_download.stream.read().startswith(b"%PDF-")
                    history.record_transfer(
                        student,
                        first_download.resource,
                        first_download.attachment,
                    )
                finally:
                    first_download.stream.close()

                preview = files.open_preview(student, resource.id, attachment.id)
                try:
                    assert preview.stream.read().startswith(b"%PDF-")
                finally:
                    preview.stream.close()
                items, total = history.list_mine(
                    student,
                    DownloadHistoryQuery(sort=DownloadHistorySort.NEWEST),
                )
                assert total == 1
                assert items[0].file is not None
                assert items[0].file.original_filename == "history-guide.pdf"

                second_download = files.open_download(student, resource.id, attachment.id)
                try:
                    history.record_transfer(
                        student,
                        second_download.resource,
                        second_download.attachment,
                    )
                finally:
                    second_download.stream.close()
                items, total = history.list_mine(student, DownloadHistoryQuery())
                assert total == 2
                assert all(item.resource.id == resource.id for item in items)

                files.delete(lecturer, resource.id, attachment.id)
                resources.archive(lecturer, resource.id)
                retained, total = history.list_mine(student, DownloadHistoryQuery())
                assert total == 2
                assert all(item.file is None for item in retained)
                assert all(item.resource is None and not item.available for item in retained)
                assert all(item.snapshot.resource_title == "Persistent download history guide" for item in retained)
        finally:
            transaction.rollback()
            engine.dispose()
