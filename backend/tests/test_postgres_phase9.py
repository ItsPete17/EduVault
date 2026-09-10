from io import BytesIO
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import ConflictError, ForbiddenError
from app.db.base import Base
from app.models.user import User
from app.repositories.admin_user import SQLAlchemyAdminUserRepository
from app.repositories.analytics import SQLAlchemyAnalyticsRepository
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.repositories.download_history import SQLAlchemyDownloadHistoryRepository
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.resource_file import SQLAlchemyResourceFileRepository
from app.repositories.user import SQLAlchemyUserRepository
from app.schemas.admin_user import AdminUserQuery, AdminUserUpdate
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.schemas.download_history import DownloadHistoryQuery
from app.schemas.resource import ResourceCreate, ResourceUpdate
from app.services.admin_user import AdminUserService
from app.services.analytics import AnalyticsService
from app.services.catalog import CatalogService
from app.services.download_history import DownloadHistoryService
from app.services.resource import ResourceService
from app.services.resource_file import ResourceFileService
from app.services.storage import LocalStorageService

pytestmark = [pytest.mark.postgres, pytest.mark.skipif(not settings.test_database_url, reason="Dedicated TEST_DATABASE_URL required")]


def test_postgres_phase9_account_and_snapshot_privacy(tmp_path):
    test_url = make_url(settings.test_database_url)
    dev_url = make_url(settings.database_url)
    identity = lambda url: (url.host, url.port or 5432, url.database)
    assert test_url.get_backend_name() == "postgresql"
    assert "test" in (test_url.database or "").lower() and identity(test_url) != identity(dev_url)
    engine = create_engine(test_url)
    suffix = uuid4().hex[:8]
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            Base.metadata.create_all(connection)
            with Session(connection, expire_on_commit=False) as db:
                users = SQLAlchemyUserRepository(db)
                def user(role):
                    return users.create(User(full_name=f"{role.value} {suffix}", email=f"{role.value}-{suffix}@example.edu", hashed_password="test-only", role=role, is_active=True))
                student, lecturer, admin = user(UserRole.STUDENT), user(UserRole.LECTURER), user(UserRole.ADMIN)
                accounts = AdminUserService(SQLAlchemyAdminUserRepository(db))
                catalog_repo = SQLAlchemyCatalogRepository(db)
                catalog = CatalogService(catalog_repo)
                category = catalog.create_category(CategoryCreate(name=f"Safe Notes {suffix}"))
                subject = catalog.create_subject(SubjectCreate(name=f"Safe Subject {suffix}", code=f"S{suffix}"))
                resources_repo = SQLAlchemyResourceRepository(db)
                resources = ResourceService(resources_repo, catalog_repo)
                resource = resources.create(lecturer, ResourceCreate(title="Original approved title", category_id=category.id, subject_id=subject.id))
                files = ResourceFileService(resources_repo, SQLAlchemyResourceFileRepository(db), LocalStorageService(tmp_path / "private"), max_upload_size_bytes=1024, max_upload_size_mb=1)
                attachment = files.upload(lecturer, resource.id, BytesIO(b"%PDF-1.7\ntest\n%%EOF"), "original.pdf", "application/pdf")
                resource.status = ResourceStatus.APPROVED
                resources_repo.save(resource)
                histories = DownloadHistoryService(SQLAlchemyDownloadHistoryRepository(db))
                opened = files.open_download(student, resource.id, attachment.id)
                try:
                    histories.record_transfer(student, opened.resource, opened.attachment)
                finally:
                    opened.stream.close()
                private_category = catalog.create_category(CategoryCreate(name=f"Confidential Category {suffix}"))
                private_subject = catalog.create_subject(SubjectCreate(name=f"Confidential Subject {suffix}", code=f"P{suffix}"))
                resources.update(lecturer, resource.id, ResourceUpdate(title="Confidential Exam Draft", category_id=private_category.id, subject_id=private_subject.id))
                db.expire_all()
                rows, total = histories.list_mine(student, DownloadHistoryQuery())
                assert total == 1 and rows[0].resource is None and rows[0].file is None and not rows[0].available
                assert rows[0].snapshot.resource_title == "Original approved title"
                assert rows[0].snapshot.category_name == category.name
                assert rows[0].snapshot.subject_name == subject.name
                assert "Confidential" not in rows[0].model_dump_json()
                assert histories.list_mine(student, DownloadHistoryQuery(search="Confidential"))[1] == 0
                assert histories.list_mine(student, DownloadHistoryQuery(search="Original"))[1] == 1
                resource.status = ResourceStatus.APPROVED
                resources_repo.save(resource)
                assert histories.list_mine(student, DownloadHistoryQuery())[0][0].available
                files.delete(lecturer, resource.id, attachment.id)
                resources.archive(lecturer, resource.id)
                retained = histories.list_mine(student, DownloadHistoryQuery())[0][0]
                assert retained.file is None and retained.snapshot.original_filename == "original.pdf"
                with pytest.raises(ConflictError):
                    accounts.update(admin, lecturer.id, AdminUserUpdate(role="student"))
                before = AnalyticsService(SQLAlchemyAnalyticsRepository(db)).admin(admin).accounts
                accounts.update(admin, student.id, AdminUserUpdate(role="lecturer"))
                after = AnalyticsService(SQLAlchemyAnalyticsRepository(db)).admin(admin).accounts
                assert after.student == before.student - 1 and after.lecturer == before.lecturer + 1 and after.total == before.total
                accounts.update(admin, student.id, AdminUserUpdate(role="student"))
                accounts.update(admin, lecturer.id, AdminUserUpdate(is_active=False))
                assert resources_repo.get_by_id(resource.id).uploader_id == lecturer.id
                with pytest.raises(ForbiddenError):
                    resources.create(lecturer, ResourceCreate(title="Must not create", category_id=category.id, subject_id=subject.id))
                accounts.update(admin, lecturer.id, AdminUserUpdate(is_active=True))
                statements = []
                def count_query(*args):
                    statements.append(args[2])
                event.listen(connection, "before_cursor_execute", count_query)
                try:
                    page, count = accounts.list_users(admin, AdminUserQuery(search=suffix, role=UserRole.LECTURER, is_active=True))
                    assert count == 1 and page[0].owned_resource_count == 1
                    assert len(statements) == 2  # SQL total + paged rows with aggregate counts, no N+1.
                finally:
                    event.remove(connection, "before_cursor_execute", count_query)
                assert accounts.list_users(admin, AdminUserQuery(search="%"))[1] == 0
                assert accounts.list_users(admin, AdminUserQuery(search="_"))[1] == 0
        finally:
            transaction.rollback()
            engine.dispose()
