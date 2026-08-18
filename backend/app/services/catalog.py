import re
import unicodedata

from app.core.exceptions import ConflictError, NotFoundError
from app.models.category import Category
from app.models.subject import Subject
from app.repositories.catalog import CatalogRepository
from app.schemas.catalog import CategoryCreate, CategoryUpdate, SubjectCreate, SubjectUpdate


def slugify(value: str) -> str:
    ascii_value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_value.casefold()).strip("-")
    if len(slug) < 2:
        raise ConflictError("Category name must produce a meaningful slug")
    return slug[:120].rstrip("-")


class CatalogService:
    def __init__(self, catalog: CatalogRepository) -> None:
        self.catalog = catalog

    def list_categories(self) -> list[Category]:
        return self.catalog.list_categories()

    def get_category(self, category_id: int) -> Category:
        category = self.catalog.get_category(category_id)
        if category is None:
            raise NotFoundError("Category not found")
        return category

    def create_category(self, data: CategoryCreate) -> Category:
        slug = data.slug or slugify(data.name)
        self._ensure_category_unique(data.name, slug)
        return self.catalog.create_category(
            Category(name=data.name, slug=slug, description=data.description)
        )

    def update_category(self, category_id: int, data: CategoryUpdate) -> Category:
        category = self.get_category(category_id)
        values = data.model_dump(exclude_unset=True)
        name = values.get("name", category.name)
        if "slug" in values:
            slug = values["slug"]
        elif "name" in values:
            slug = slugify(name)
        else:
            slug = category.slug
        self._ensure_category_unique(name, slug, exclude_id=category.id)
        category.name = name
        category.slug = slug
        if "description" in values:
            category.description = values["description"]
        return self.catalog.save_category(category)

    def delete_category(self, category_id: int) -> None:
        category = self.get_category(category_id)
        if self.catalog.category_in_use(category_id):
            raise ConflictError("This category cannot be deleted because resources currently use it")
        self.catalog.delete_category(category)

    def list_subjects(self) -> list[Subject]:
        return self.catalog.list_subjects()

    def get_subject(self, subject_id: int) -> Subject:
        subject = self.catalog.get_subject(subject_id)
        if subject is None:
            raise NotFoundError("Subject not found")
        return subject

    def create_subject(self, data: SubjectCreate) -> Subject:
        self._ensure_subject_unique(data.name, data.code)
        return self.catalog.create_subject(
            Subject(name=data.name, code=data.code, description=data.description)
        )

    def update_subject(self, subject_id: int, data: SubjectUpdate) -> Subject:
        subject = self.get_subject(subject_id)
        values = data.model_dump(exclude_unset=True)
        name = values.get("name", subject.name)
        code = values.get("code", subject.code)
        self._ensure_subject_unique(name, code, exclude_id=subject.id)
        subject.name = name
        subject.code = code
        if "description" in values:
            subject.description = values["description"]
        return self.catalog.save_subject(subject)

    def delete_subject(self, subject_id: int) -> None:
        subject = self.get_subject(subject_id)
        if self.catalog.subject_in_use(subject_id):
            raise ConflictError("This subject cannot be deleted because resources currently use it")
        self.catalog.delete_subject(subject)

    def _ensure_category_unique(self, name: str, slug: str, exclude_id: int | None = None) -> None:
        by_name = self.catalog.find_category_by_name(name)
        by_slug = self.catalog.find_category_by_slug(slug)
        if (by_name and by_name.id != exclude_id) or (by_slug and by_slug.id != exclude_id):
            raise ConflictError("A category with this name or slug already exists")

    def _ensure_subject_unique(self, name: str, code: str, exclude_id: int | None = None) -> None:
        by_name = self.catalog.find_subject_by_name(name)
        by_code = self.catalog.find_subject_by_code(code)
        if (by_name and by_name.id != exclude_id) or (by_code and by_code.id != exclude_id):
            raise ConflictError("A subject with this name or code already exists")
