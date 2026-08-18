from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ReviewDecision, UserRole
from app.core.exceptions import NotFoundError
from app.db.base import Base
from app.models.user import User
from app.repositories.analytics import SQLAlchemyAnalyticsRepository
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.repositories.download_history import SQLAlchemyDownloadHistoryRepository
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.resource_file import SQLAlchemyResourceFileRepository
from app.repositories.review import SQLAlchemyReviewRepository
from app.repositories.saved_resource import SQLAlchemySavedResourceRepository
from app.repositories.user import SQLAlchemyUserRepository
from app.repositories.view_history import SQLAlchemyViewHistoryRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.schemas.download_history import DownloadHistoryQuery
from app.schemas.engagement import EngagementQuery
from app.schemas.resource import ResourceCreate, ResourceUpdate
from app.schemas.review import ReviewRequest
from app.services.analytics import AnalyticsService
from app.services.catalog import CatalogService
from app.services.download_history import DownloadHistoryService
from app.services.resource import ResourceService
from app.services.resource_file import ResourceFileService
from app.services.review import ReviewService
from app.services.saved_resource import SavedResourceService
from app.services.storage import LocalStorageService
from app.services.view_history import ViewHistoryService


TEST_DATABASE_URL = settings.test_database_url
pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(
        not TEST_DATABASE_URL,
        reason="Set TEST_DATABASE_URL to a dedicated PostgreSQL test database",
    ),
]


def test_postgres_saved_view_download_and_analytics_lifecycle(tmp_path: Path) -> None:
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
                        full_name="Analytics Lecturer",
                        email=f"analytics-lecturer-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.LECTURER,
                        is_active=True,
                    )
                )
                admin = users.create(
                    User(
                        full_name="Analytics Administrator",
                        email=f"analytics-admin-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.ADMIN,
                        is_active=True,
                    )
                )
                student = users.create(
                    User(
                        full_name="Analytics Student",
                        email=f"analytics-student-{suffix}@example.edu",
                        hashed_password="not-used",
                        role=UserRole.STUDENT,
                        is_active=True,
                    )
                )

                catalog_repo = SQLAlchemyCatalogRepository(db)
                catalog = CatalogService(catalog_repo)
                category = catalog.create_category(
                    CategoryCreate(name=f"Engagement {suffix}")
                )
                subject = catalog.create_subject(
                    SubjectCreate(
                        name=f"Engagement Analytics {suffix}",
                        code=f"E{suffix.upper()}",
                    )
                )
                resource_repo = SQLAlchemyResourceRepository(db)
                resources = ResourceService(resource_repo, catalog_repo)
                resource = resources.create(
                    lecturer,
                    ResourceCreate(
                        title="PostgreSQL engagement guide",
                        description="Exercises saved, view, download, and analytics data.",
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
                    BytesIO(b"%PDF-1.7\nengagement analytics\n%%EOF"),
                    "engagement-guide.pdf",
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

                saved = SavedResourceService(
                    SQLAlchemySavedResourceRepository(db),
                    resource_repo,
                )
                saved.save(student, resource.id)
                views = ViewHistoryService(
                    SQLAlchemyViewHistoryRepository(db),
                    resource_repo,
                    catalog_repo,
                )
                _, first_recorded = views.record(student, resource.id)
                _, duplicate_recorded = views.record(student, resource.id)
                assert first_recorded is True
                assert duplicate_recorded is False

                download = files.open_download(student, resource.id, attachment.id)
                try:
                    DownloadHistoryService(
                        SQLAlchemyDownloadHistoryRepository(db)
                    ).record_transfer(
                        student,
                        download.resource,
                        download.attachment,
                    )
                finally:
                    download.stream.close()

                analytics = AnalyticsService(SQLAlchemyAnalyticsRepository(db))
                personal = analytics.personal(student)
                assert personal.saved_resources == 1
                assert personal.total_downloads == 1
                assert personal.total_views == 1
                lecturer_metrics = analytics.lecturer(lecturer)
                assert lecturer_metrics.total_downloads == 1
                assert lecturer_metrics.total_views == 1
                assert lecturer_metrics.top_downloaded[0].id == resource.id
                assert lecturer_metrics.top_viewed[0].id == resource.id
                admin_metrics = analytics.admin(admin)
                assert admin_metrics.total_downloads == 1
                assert admin_metrics.total_views == 1
                assert admin_metrics.accounts.student >= 1

                resources.update(
                    lecturer,
                    resource.id,
                    ResourceUpdate(description="Materially revised engagement guide."),
                )
                saved_items, saved_total = saved.list_mine(student, EngagementQuery())
                assert saved_items == [] and saved_total == 0
                view_items, view_total = views.list_mine(student, EngagementQuery())
                assert view_total == 1
                assert view_items[0].available is False
                assert view_items[0].resource is None
                with pytest.raises(NotFoundError):
                    resources.get_visible(resource.id, student)
                assert DownloadHistoryService(
                    SQLAlchemyDownloadHistoryRepository(db)
                ).list_mine(student, DownloadHistoryQuery())[1] == 1

                reviews.review(
                    admin,
                    resource.id,
                    ReviewRequest(decision=ReviewDecision.APPROVED),
                )
                saved_items, saved_total = saved.list_mine(student, EngagementQuery())
                assert saved_total == 1
                assert saved_items[0].resource.id == resource.id
        finally:
            transaction.rollback()
            engine.dispose()
