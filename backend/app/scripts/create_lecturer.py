import argparse
from getpass import getpass

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.exceptions import DuplicateEmailError
from app.core.validation import normalize_email, validate_password_length
from app.db.session import SessionLocal
from app.repositories.user import SQLAlchemyUserRepository
from app.scripts.create_admin import required_input
from app.services.auth import AuthenticationService


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Create an EduVault lecturer account")
    parser.add_argument("--full-name", help="Lecturer's display name")
    parser.add_argument("--email", help="Lecturer's email address")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    try:
        full_name = required_input("Full name: ", args.full_name)
        if len(full_name) < 2 or len(full_name) > 120:
            raise ValueError("Full name must contain between 2 and 120 characters")
        email_input = required_input("Email: ", args.email)
        email = normalize_email(str(TypeAdapter(EmailStr).validate_python(email_input)))
        password = getpass("Password: ")
        validate_password_length(password)
        if password != getpass("Confirm password: "):
            raise ValueError("Passwords do not match")
    except (ValueError, ValidationError) as exc:
        raise SystemExit(f"Invalid input: {exc}") from exc

    with SessionLocal() as db:
        try:
            user = AuthenticationService(SQLAlchemyUserRepository(db)).create_lecturer(
                full_name=full_name,
                email=email,
                password=password,
            )
        except DuplicateEmailError as exc:
            raise SystemExit("An account with this email already exists") from exc
        except SQLAlchemyError as exc:
            raise SystemExit(
                "Could not create the lecturer. Check DATABASE_URL and apply migrations first."
            ) from exc

    print(f"Lecturer created: {user.full_name} <{user.email}>")


if __name__ == "__main__":
    main()
