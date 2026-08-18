from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ResourceStatus, ReviewDecision, UserRole
from app.db.base import Base
from app.models.user import User
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.resource_file import SQLAlchemyResourceFileRepository
from app.repositories.review import SQLAlchemyReviewRepository
from app.repositories.user import SQLAlchemyUserRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.schemas.resource import ResourceCreate, ResourceListQuery, ResourceUpdate
from app.schemas.review import ReviewQueueQuery, ReviewRequest
from app.services.catalog import CatalogService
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


def test_postgres_review_audit_and_resubmission_lifecycle(tmp_path: Path) -> None:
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
                        full_name="Review Lecturer",
                        email=f"review-lecturer-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.LECTURER,
                        is_active=True,
                    )
                )
                admin = users.create(
                    User(
                        full_name="Review Administrator",
                        email=f"review-admin-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.ADMIN,
                        is_active=True,
                    )
                )
                student = users.create(
                    User(
                        full_name="Review Student",
                        email=f"review-student-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.STUDENT,
                        is_active=True,
                    )
                )
                catalog_repo = SQLAlchemyCatalogRepository(db)
                catalog = CatalogService(catalog_repo)
                category = catalog.create_category(CategoryCreate(name=f"Review {suffix}"))
                subject = catalog.create_subject(
                    SubjectCreate(name=f"Review Workflow {suffix}", code=f"R{suffix.upper()}")
                )
                resource_repo = SQLAlchemyResourceRepository(db)
                resources = ResourceService(resource_repo, catalog_repo)
                resource = resources.create(
                    lecturer,
                    ResourceCreate(
                        title="Review workflow guide",
                        description="Exercises real PostgreSQL review persistence.",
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
                    BytesIO(b"%PDF-1.7\nreview workflow\n%%EOF"),
                    "review-guide.pdf",
                    "application/pdf",
                )
                review_repo = SQLAlchemyReviewRepository(db)
                reviews = ReviewService(resource_repo, file_repo, review_repo)
                queue, total = reviews.queue(admin, ReviewQueueQuery())
                assert total == 1
                assert queue[0].id == resource.id and queue[0].attachment_count == 1

                approval = reviews.review(
                    admin,
                    resource.id,
                    ReviewRequest(decision=ReviewDecision.APPROVED),
                )
                assert approval.decision == ReviewDecision.APPROVED
                approved_resource = resource_repo.get_by_id(resource.id)
                assert approved_resource is not None
                assert approved_resource.status == ResourceStatus.APPROVED
                assert approved_resource.approved_by == admin.id
                assert approved_resource.approved_at is not None
                public, total = resources.list_public(ResourceListQuery())
                assert total == 1 and public[0].id == resource.id
                download = files.open_download(student, resource.id, attachment.id)
                try:
                    assert download.stream.read().startswith(b"%PDF-")
                finally:
                    download.stream.close()

                resubmitted = resources.update(
                    lecturer,
                    resource.id,
                    ResourceUpdate(title="Revised review workflow guide"),
                )
                assert resubmitted.status == ResourceStatus.PENDING
                assert len(review_repo.list_for_resource(resource.id)) == 1
                assert resources.list_public(ResourceListQuery())[1] == 0

                rejection = reviews.review(
                    admin,
                    resource.id,
                    ReviewRequest(
                        decision=ReviewDecision.REJECTED,
                        reason="Please add complete worked examples.",
                    ),
                )
                assert rejection.decision == ReviewDecision.REJECTED
                rejected_resource = resource_repo.get_by_id(resource.id)
                assert rejected_resource is not None
                assert rejected_resource.rejection_reason == "Please add complete worked examples."

                fixed = resources.update(
                    lecturer,
                    resource.id,
                    ResourceUpdate(description="Now includes complete worked examples."),
                )
                assert fixed.status == ResourceStatus.PENDING
                assert fixed.rejection_reason is None
                reviews.review(
                    admin,
                    resource.id,
                    ReviewRequest(decision=ReviewDecision.APPROVED),
                )
                history = review_repo.list_for_resource(resource.id)
                assert [item.decision for item in history] == [
                    ReviewDecision.APPROVED,
                    ReviewDecision.REJECTED,
                    ReviewDecision.APPROVED,
                ]
                assert history[0].reviewer.id == admin.id
                assert resource_repo.get_by_id(resource.id).status == ResourceStatus.APPROVED
                assert resources.list_public(ResourceListQuery())[1] == 1
        finally:
            transaction.rollback()
            engine.dispose()
