from datetime import datetime, timezone
from io import BytesIO
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ResourceStatus, UserRole
from app.db.base import Base
from app.models.user import User
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.resource_file import SQLAlchemyResourceFileRepository
from app.repositories.user import SQLAlchemyUserRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.schemas.resource import ResourceCreate
from app.services.catalog import CatalogService
from app.services.resource import ResourceService
from app.services.resource_file import ResourceFileService
from app.services.storage import LocalStorageService


TEST_DATABASE_URL = settings.test_database_url
pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(
        not TEST_DATABASE_URL,
        reason="Set TEST_DATABASE_URL to a dedicated PostgreSQL test database",
    ),
]


def test_postgres_attachment_persistence_and_private_storage(tmp_path) -> None:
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
                        full_name="Attachment Lecturer",
                        email=f"attachment-lecturer-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.LECTURER,
                        is_active=True,
                    )
                )
                student = users.create(
                    User(
                        full_name="Attachment Student",
                        email=f"attachment-student-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.STUDENT,
                        is_active=True,
                    )
                )
                catalog_repo = SQLAlchemyCatalogRepository(db)
                catalog = CatalogService(catalog_repo)
                category = catalog.create_category(CategoryCreate(name=f"Files {suffix}"))
                subject = catalog.create_subject(
                    SubjectCreate(name=f"File Systems {suffix}", code=f"F{suffix.upper()}")
                )
                resource_repo = SQLAlchemyResourceRepository(db)
                resource = ResourceService(resource_repo, catalog_repo).create(
                    lecturer,
                    ResourceCreate(
                        title="PostgreSQL Attachment Guide",
                        description="Exercises the actual metadata repository.",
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
                    BytesIO(b"%PDF-1.7\n%%EOF"),
                    "postgres-guide.pdf",
                    "application/pdf",
                )
                assert file_repo.get_for_resource(resource.id, attachment.id) is not None
                assert storage.exists(attachment.storage_path)

                resource.status = ResourceStatus.APPROVED
                resource.approved_by = None
                resource.approved_at = datetime.now(timezone.utc)
                resource_repo.save(resource)
                download = files.open_download(student, resource.id, attachment.id)
                try:
                    assert download.stream.read().startswith(b"%PDF-")
                finally:
                    download.stream.close()

                second = files.upload(
                    lecturer,
                    resource.id,
                    BytesIO(b"%PDF-1.7\nsecond\n%%EOF"),
                    "second-guide.pdf",
                    "application/pdf",
                )
                assert resource.status == ResourceStatus.PENDING
                assert len(file_repo.list_for_resource(resource.id)) == 2
                files.delete(lecturer, resource.id, attachment.id)
                files.delete(lecturer, resource.id, second.id)
                assert file_repo.list_for_resource(resource.id) == []
                assert not storage.exists(attachment.storage_path)
                assert not storage.exists(second.storage_path)
        finally:
            transaction.rollback()
            engine.dispose()
