import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import ResourceStatus, UserRole
from app.db.base import Base
from app.models.resource import Resource
from app.models.user import User
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.user import SQLAlchemyUserRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.schemas.resource import ResourceCreate, ResourceListQuery
from app.services.catalog import CatalogService
from app.services.resource import ResourceService

TEST_DATABASE_URL = settings.test_database_url
pytestmark = [
    pytest.mark.postgres,
    pytest.mark.skipif(
        not TEST_DATABASE_URL,
        reason="Set TEST_DATABASE_URL to a dedicated PostgreSQL test database",
    ),
]


def test_postgres_resource_query_path() -> None:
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

    engine = create_engine(TEST_DATABASE_URL)
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            Base.metadata.create_all(connection)
            with Session(connection, expire_on_commit=False) as db:
                users = SQLAlchemyUserRepository(db)
                lecturer = users.create(
                    User(
                        full_name="PostgreSQL Lecturer",
                        email="postgres-test-lecturer@example.edu",
                        hashed_password="not-used",
                        role=UserRole.LECTURER,
                        is_active=True,
                    )
                )
                catalog_repo = SQLAlchemyCatalogRepository(db)
                catalog = CatalogService(catalog_repo)
                category = catalog.create_category(CategoryCreate(name="PostgreSQL Notes"))
                subject = catalog.create_subject(
                    SubjectCreate(name="PostgreSQL Systems", code="PGT301")
                )
                resource_repo = SQLAlchemyResourceRepository(db)
                resources = ResourceService(resource_repo, catalog_repo)
                resource = resources.create(
                    lecturer,
                    ResourceCreate(
                        title="PostgreSQL Searchable Guide",
                        description="Dedicated integration test record.",
                        category_id=category.id,
                        subject_id=subject.id,
                    ),
                )
                resource.status = ResourceStatus.APPROVED
                resource_repo.save(resource)

                items, total = resources.list_public(
                    ResourceListQuery(search="searchable", category_id=category.id, size=1)
                )
                assert total == 1
                assert items[0].subject.code == "PGT301"
        finally:
            transaction.rollback()
            engine.dispose()
