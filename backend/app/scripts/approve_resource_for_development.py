import argparse
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.enums import ResourceStatus, UserRole
from app.core.validation import normalize_email
from app.db.session import SessionLocal
from app.models.resource import Resource
from app.models.user import User


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Approve one demo resource before the Phase 5 review workflow exists"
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

    try:
        with SessionLocal() as db:
            admin = db.scalar(
                select(User).where(User.email == normalize_email(args.admin_email))
            )
            if admin is None or admin.role != UserRole.ADMIN or not admin.is_active:
                raise SystemExit("An active administrator with that email was not found")
            resource = db.get(Resource, args.resource_id)
            if resource is None:
                raise SystemExit("Resource not found")
            if resource.status == ResourceStatus.ARCHIVED:
                raise SystemExit("Archived resources cannot be approved")

            resource.status = ResourceStatus.APPROVED
            resource.approved_by = admin.id
            resource.approved_at = datetime.now(timezone.utc)
            resource.rejection_reason = None
            db.commit()
    except SQLAlchemyError as exc:
        raise SystemExit("Could not approve the development resource") from exc

    print(f"Development resource approved: {args.resource_id}")


if __name__ == "__main__":
    main()
