from app.core.enums import UserRole
from app.core.identity_security import utcnow
from app.core.exceptions import DuplicateEmailError
from app.core.security import DUMMY_PASSWORD_HASH, hash_password, verify_password
from app.core.validation import normalize_email
from app.models.user import User
from app.repositories.user import UserRepository
from app.schemas.auth import UserRegister


class AuthenticationService:
    def __init__(self, users: UserRepository) -> None:
        self.users = users

    def register_student(self, registration: UserRegister) -> User:
        return self._create_user(
            full_name=registration.full_name,
            email=str(registration.email),
            password=registration.password.get_secret_value(),
            role=UserRole.STUDENT,
        )

    def create_admin(self, full_name: str, email: str, password: str) -> User:
        return self._create_user(
            full_name=full_name.strip(),
            email=normalize_email(email),
            password=password,
            role=UserRole.ADMIN,
        )

    def create_lecturer(self, full_name: str, email: str, password: str) -> User:
        return self._create_user(
            full_name=full_name.strip(),
            email=normalize_email(email),
            password=password,
            role=UserRole.LECTURER,
        )

    def authenticate(self, email: str, password: str) -> User | None:
        user = self.users.get_by_email(normalize_email(email))
        if user is None:
            verify_password(password, DUMMY_PASSWORD_HASH)
            return None
        if not verify_password(password, user.hashed_password) or not user.is_active:
            return None
        return user

    def _create_user(self, full_name: str, email: str, password: str, role: UserRole) -> User:
        normalized_email = normalize_email(email)
        if self.users.get_by_email(normalized_email) is not None:
            raise DuplicateEmailError

        return self.users.create(
            User(
                full_name=full_name,
                email=normalized_email,
                hashed_password=hash_password(password),
                role=role,
                is_active=True,
                email_verified_at=utcnow() if role != UserRole.STUDENT else None,
            )
        )
