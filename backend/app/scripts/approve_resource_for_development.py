import argparse

from sqlalchemy import select

from app.core.config import settings
from app.core.enums import ReviewDecision, UserRole
from app.core.exceptions import ConflictError, NotFoundError, ReviewPersistenceError
from app.core.validation import normalize_email
from app.db.session import SessionLocal
from app.models.user import User
from app.repositories.resource import SQLAlchemyResourceRepository
from app.repositories.resource_file import SQLAlchemyResourceFileRepository
from app.repositories.review import SQLAlchemyReviewRepository
from app.schemas.review import ReviewRequest
from app.services.review import ReviewService


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Create a development-only approval through the audited review service"
    )
    parser.add_argument("--resource-id", type=int, required=True)
    parser.add_argument("--admin-email", required=True)
    return parser.parse_args()


def main() -> None:
    if settings.app_env.casefold() != "development":
        raise SystemExit("This command is available only when APP_ENV=development")

    args = parse_args()
    if args.resource_id <= 0:
        raise SystemExit("Resource ID must be positive")

    with SessionLocal() as db:
        admin = db.scalar(
            select(User).where(User.email == normalize_email(args.admin_email))
        )
        if admin is None or admin.role != UserRole.ADMIN or not admin.is_active:
            raise SystemExit("An active administrator with that email was not found")
        service = ReviewService(
            SQLAlchemyResourceRepository(db),
            SQLAlchemyResourceFileRepository(db),
            SQLAlchemyReviewRepository(db),
        )
        try:
            service.review(
                admin,
                args.resource_id,
                ReviewRequest(decision=ReviewDecision.APPROVED),
            )
        except (ConflictError, NotFoundError, ReviewPersistenceError) as exc:
            raise SystemExit(str(exc)) from exc

    print(f"Development resource approved: {args.resource_id}")


if __name__ == "__main__":
    main()
