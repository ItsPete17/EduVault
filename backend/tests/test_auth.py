import asyncio
from datetime import timedelta

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient, Response

from app.api.dependencies import get_user_repository, require_roles
from app.core.enums import UserRole
from app.core.security import create_access_token, verify_password
from app.main import app
from app.models.user import User
from tests.fakes import InMemoryUserRepository

PASSWORD = "SecurePass123!"
REGISTER_PAYLOAD = {
    "full_name": "Taylor Morgan",
    "email": "Taylor.Morgan@Example.edu",
    "password": PASSWORD,
}


def api_request(method: str, path: str, **kwargs: object) -> Response:
    async def send() -> Response:
        transport = ASGITransport(app=app)
        cookies = kwargs.pop("cookies", None)
        async with AsyncClient(transport=transport, base_url="http://test", cookies=cookies) as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(send())


@pytest.fixture
def users() -> InMemoryUserRepository:
    repository = InMemoryUserRepository()
    app.dependency_overrides[get_user_repository] = lambda: repository
    yield repository
    app.dependency_overrides.clear()


def register_student(**overrides: object) -> Response:
    payload = {**REGISTER_PAYLOAD, **overrides}
    return api_request("POST", "/api/v1/auth/register", json=payload)


def login(email: str = "taylor.morgan@example.edu", password: str = PASSWORD) -> Response:
    return api_request(
        "POST",
        "/api/v1/auth/login",
        data={"username": email, "password": password},
    )


def test_student_registration_succeeds(users: InMemoryUserRepository) -> None:
    response = register_student()

    assert response.status_code == 201
    assert response.json()["email"] == "taylor.morgan@example.edu"
    assert response.json()["role"] == "student"
    assert len(users.users) == 1


def test_duplicate_registration_is_rejected(users: InMemoryUserRepository) -> None:
    assert register_student().status_code == 201

    response = register_student(email="TAYLOR.MORGAN@example.edu")

    assert response.status_code == 409
    assert response.json()["detail"] == "Unable to create an account with these details"


def test_password_is_stored_as_argon2_hash(users: InMemoryUserRepository) -> None:
    assert register_student().status_code == 201
    stored_user = users.get_by_email("taylor.morgan@example.edu")

    assert stored_user is not None
    assert stored_user.hashed_password != PASSWORD
    assert stored_user.hashed_password.startswith("$argon2")
    assert verify_password(PASSWORD, stored_user.hashed_password)


def test_login_with_correct_password_succeeds(users: InMemoryUserRepository) -> None:
    assert register_student().status_code == 201
    from app.core.identity_security import utcnow
    users.get_by_email("taylor.morgan@example.edu").email_verified_at = utcnow()

    response = login()

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    assert response.json()["access_token"]
    assert response.json()["expires_in"] > 0


def test_login_with_incorrect_password_fails(users: InMemoryUserRepository) -> None:
    assert register_student().status_code == 201

    response = login(password="DefinitelyWrong123!")

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password."


def test_current_user_without_token_fails(users: InMemoryUserRepository) -> None:
    response = api_request("GET", "/api/v1/auth/me")

    assert response.status_code == 401


def test_current_user_with_valid_token_succeeds(users: InMemoryUserRepository) -> None:
    assert register_student().status_code == 201
    from app.core.identity_security import utcnow
    users.get_by_email("taylor.morgan@example.edu").email_verified_at = utcnow()
    token = login().json()["access_token"]

    response = api_request(
        "GET",
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["full_name"] == "Taylor Morgan"
    assert response.json()["role"] == "student"


def test_invalid_and_expired_tokens_fail(users: InMemoryUserRepository) -> None:
    assert register_student().status_code == 201
    stored_user = users.get_by_email("taylor.morgan@example.edu")
    assert stored_user is not None
    expired_token = create_access_token(
        stored_user.id,
        stored_user.role,
        expires_delta=timedelta(seconds=-1),
    )

    for token in ("not-a-valid-token", expired_token):
        response = api_request(
            "GET",
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 401
        assert response.json()["detail"] == "Could not validate credentials"


@pytest.mark.parametrize("forbidden_role", ["admin", "lecturer"])
def test_public_registration_cannot_select_privileged_roles(
    users: InMemoryUserRepository,
    forbidden_role: str,
) -> None:
    response = register_student(role=forbidden_role)

    assert response.status_code == 422
    assert users.users == {}


def test_role_authorization_helper_rejects_unauthorized_user() -> None:
    student = User(
        id=1,
        full_name="Student User",
        email="student@example.edu",
        hashed_password="not-returned",
        role=UserRole.STUDENT,
        is_active=True,
    )
    admin = User(
        id=2,
        full_name="Admin User",
        email="admin@example.edu",
        hashed_password="not-returned",
        role=UserRole.ADMIN,
        is_active=True,
    )
    admin_only = require_roles(UserRole.ADMIN)

    with pytest.raises(HTTPException) as exception:
        admin_only(current_user=student)

    assert exception.value.status_code == 403
    assert admin_only(current_user=admin) is admin
