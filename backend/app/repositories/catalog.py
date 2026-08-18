from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError
from app.models.category import Category
from app.models.resource import Resource
from app.models.subject import Subject


class CatalogRepository(Protocol):
    def list_categories(self) -> list[Category]: ...
    def get_category(self, category_id: int) -> Category | None: ...
    def find_category_by_name(self, name: str) -> Category | None: ...
    def find_category_by_slug(self, slug: str) -> Category | None: ...
    def create_category(self, category: Category) -> Category: ...
    def save_category(self, category: Category) -> Category: ...
    def category_in_use(self, category_id: int) -> bool: ...
    def delete_category(self, category: Category) -> None: ...
    def list_subjects(self) -> list[Subject]: ...
    def get_subject(self, subject_id: int) -> Subject | None: ...
    def find_subject_by_name(self, name: str) -> Subject | None: ...
    def find_subject_by_code(self, code: str) -> Subject | None: ...
    def create_subject(self, subject: Subject) -> Subject: ...
    def save_subject(self, subject: Subject) -> Subject: ...
    def subject_in_use(self, subject_id: int) -> bool: ...
    def delete_subject(self, subject: Subject) -> None: ...


class SQLAlchemyCatalogRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_categories(self) -> list[Category]:
        return list(self.db.scalars(select(Category).order_by(func.lower(Category.name))))

    def get_category(self, category_id: int) -> Category | None:
        return self.db.get(Category, category_id)

    def find_category_by_name(self, name: str) -> Category | None:
        return self.db.scalar(select(Category).where(func.lower(Category.name) == name.casefold()))

    def find_category_by_slug(self, slug: str) -> Category | None:
        return self.db.scalar(select(Category).where(Category.slug == slug))

    def create_category(self, category: Category) -> Category:
        return self._save(category, "A category with this name or slug already exists")

    def save_category(self, category: Category) -> Category:
        return self._save(category, "A category with this name or slug already exists")

    def category_in_use(self, category_id: int) -> bool:
        return self.db.scalar(
            select(Resource.id).where(Resource.category_id == category_id).limit(1)
        ) is not None

    def delete_category(self, category: Category) -> None:
        self._delete(category, "This category cannot be deleted because resources currently use it")

    def list_subjects(self) -> list[Subject]:
        return list(self.db.scalars(select(Subject).order_by(func.lower(Subject.name))))

    def get_subject(self, subject_id: int) -> Subject | None:
        return self.db.get(Subject, subject_id)

    def find_subject_by_name(self, name: str) -> Subject | None:
        return self.db.scalar(select(Subject).where(func.lower(Subject.name) == name.casefold()))

    def find_subject_by_code(self, code: str) -> Subject | None:
        return self.db.scalar(select(Subject).where(func.upper(Subject.code) == code.upper()))

    def create_subject(self, subject: Subject) -> Subject:
        return self._save(subject, "A subject with this name or code already exists")

    def save_subject(self, subject: Subject) -> Subject:
        return self._save(subject, "A subject with this name or code already exists")

    def subject_in_use(self, subject_id: int) -> bool:
        return self.db.scalar(
            select(Resource.id).where(Resource.subject_id == subject_id).limit(1)
        ) is not None

    def delete_subject(self, subject: Subject) -> None:
        self._delete(subject, "This subject cannot be deleted because resources currently use it")

    def _save(self, entity: Category | Subject, message: str) -> Category | Subject:
        self.db.add(entity)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ConflictError(message) from exc
        self.db.refresh(entity)
        return entity

    def _delete(self, entity: Category | Subject, message: str) -> None:
        self.db.delete(entity)
        try:
            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ConflictError(message) from exc
