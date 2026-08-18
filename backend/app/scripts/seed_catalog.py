from sqlalchemy.exc import SQLAlchemyError

from app.core.exceptions import ConflictError
from app.db.session import SessionLocal
from app.repositories.catalog import SQLAlchemyCatalogRepository
from app.schemas.catalog import CategoryCreate, SubjectCreate
from app.services.catalog import CatalogService

CATEGORIES = (
    ("Lecture Notes", "Structured notes and course handouts."),
    ("Slides", "Presentation materials used in lectures."),
    ("Assignments", "Exercises and coursework briefs."),
    ("References", "Recommended supplementary reading."),
    ("Lab Materials", "Practical guides and laboratory exercises."),
)

SUBJECTS = (
    ("Database Systems", "DBS301"),
    ("Software Engineering", "SWE401"),
    ("Web Development", "WEB301"),
    ("Artificial Intelligence", "AI401"),
    ("Computer Networks", "NET301"),
)


def main() -> None:
    created_categories = 0
    created_subjects = 0
    try:
        with SessionLocal() as db:
            service = CatalogService(SQLAlchemyCatalogRepository(db))
            for name, description in CATEGORIES:
                if service.catalog.find_category_by_name(name) is None:
                    service.create_category(CategoryCreate(name=name, description=description))
                    created_categories += 1
            for name, code in SUBJECTS:
                if service.catalog.find_subject_by_code(code) is None:
                    service.create_subject(SubjectCreate(name=name, code=code))
                    created_subjects += 1
    except (SQLAlchemyError, ConflictError) as exc:
        raise SystemExit(
            "Could not seed the catalog. Check DATABASE_URL and apply migrations first."
        ) from exc

    print(
        f"Catalog ready: {created_categories} categories and {created_subjects} subjects created."
    )


if __name__ == "__main__":
    main()
