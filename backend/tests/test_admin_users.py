from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from app.api.dependencies import get_admin_user_repository, get_user_repository
from app.core.enums import UserRole
from tests.identity_helpers import authenticated_token
from app.core.security import hash_password
from app.main import app
from app.models.user import User
from app.repositories.admin_user import account_read
from tests.fakes import InMemoryUserRepository
from tests.test_auth import api_request

PASSWORD = "Phase9TestPassword!"
PASSWORD_HASH = hash_password(PASSWORD)


class MemoryAdminUsers:
    def __init__(self, users):
        self.users = users
        self.counts = {}

    def get(self, user_id, *, lock=False):
        return self.users.get_by_id(user_id)

    def owned_count(self, user_id):
        return self.counts.get(user_id, 0)

    def course_role_conflict(self, user_id, new_role):
        return False

    def invalidate_security(self, user_id):
        self.users.identity_repository().revoke_sessions(user_id)
        self.users.identity_repository().invalidate_tokens(user_id)

    def save(self, user):
        user.updated_at = datetime.now(timezone.utc)
        return user

    def list_users(self, query):
        items = list(self.users.users.values())
        if query.role is not None:
            items = [user for user in items if user.role == query.role]
        if query.is_active is not None:
            items = [user for user in items if user.is_active == query.is_active]
        if query.search:
            items = [user for user in items if query.search.casefold() in user.full_name.casefold() or query.search.casefold() in user.email.casefold()]
        items.sort(key=lambda user: (user.full_name.casefold(), user.id) if query.sort == "name" else (user.created_at, user.id), reverse=query.sort == "newest")
        total = len(items)
        start = (query.page - 1) * query.size
        return [account_read(user, self.owned_count(user.id)) for user in items[start:start + query.size]], total


@pytest.fixture
def accounts():
    users = InMemoryUserRepository()
    context = SimpleNamespace(users=users, repo=MemoryAdminUsers(users))
    for name, role in (("student", UserRole.STUDENT), ("lecturer", UserRole.LECTURER), ("admin", UserRole.ADMIN), ("other_admin", UserRole.ADMIN)):
        setattr(context, name, users.create(User(full_name=f"Test {name}", email=f"{name}@example.edu", hashed_password=PASSWORD_HASH, role=role, is_active=True)))
    app.dependency_overrides[get_user_repository] = lambda: users
    app.dependency_overrides[get_admin_user_repository] = lambda: context.repo
    yield context
    app.dependency_overrides.clear()


def headers(user):
    return {"Authorization": f"Bearer {authenticated_token(user)}"}


def patch_account(context, target, payload, actor=None):
    return api_request("PATCH", f"/api/v1/admin/users/{target.id}", json=payload, headers=headers(actor or context.admin))


@pytest.mark.parametrize("actor,status", [(None, 401), ("student", 403), ("lecturer", 403)])
@pytest.mark.parametrize("method,path,payload", [("GET", "/api/v1/admin/users", None), ("GET", "/api/v1/admin/users/1", None), ("PATCH", "/api/v1/admin/users/1", {"role": "lecturer"})])
def test_account_api_authorization(accounts, actor, status, method, path, payload):
    response = api_request(method, path, headers=headers(getattr(accounts, actor)) if actor else {}, json=payload)
    assert response.status_code == status
    assert accounts.student.role == UserRole.STUDENT


def test_admin_list_detail_pagination_safe_fields(accounts):
    response = api_request("GET", "/api/v1/admin/users", params={"size": 2, "page": 2}, headers=headers(accounts.admin))
    assert response.status_code == 200
    assert response.json()["total"] == 4 and response.json()["pages"] == 2
    assert len(response.json()["items"]) == 2
    detail = api_request("GET", f"/api/v1/admin/users/{accounts.student.id}", headers=headers(accounts.admin))
    assert detail.json()["owned_resource_count"] == 0
    for body in (response.text, detail.text):
        assert "hashed_password" not in body and PASSWORD_HASH not in body


@pytest.mark.parametrize("query,total", [({"search": "Test student"}, 1), ({"search": "LECTURER@example.edu"}, 1), ({"role": "admin"}, 2), ({"is_active": False}, 1), ({"is_active": True}, 3), ({"search": "missing"}, 0), ({"sort": "name"}, 4)])
def test_account_filters(accounts, query, total):
    accounts.student.is_active = False
    result = api_request("GET", "/api/v1/admin/users", params=query, headers=headers(accounts.admin))
    assert result.status_code == 200 and result.json()["total"] == total
    if query.get("sort") == "name":
        names = [item["full_name"] for item in result.json()["items"]]
        assert names == sorted(names)


@pytest.mark.parametrize("query", [{"page": 0}, {"size": 101}, {"sort": "email; DROP TABLE users"}, {"role": "superadmin"}, {"search": "x" * 201}])
def test_account_query_validation(accounts, query):
    assert api_request("GET", "/api/v1/admin/users", params=query, headers=headers(accounts.admin)).status_code == 422


def test_promote_and_demote_eligible_account_uses_current_role(accounts):
    old_token = headers(accounts.student)
    assert patch_account(accounts, accounts.student, {"role": "lecturer"}).json()["role"] == "lecturer"
    assert api_request("GET", "/api/v1/auth/me", headers=old_token).json()["role"] == "lecturer"
    assert patch_account(accounts, accounts.student, {"role": "student"}).json()["role"] == "student"
    assert api_request("GET", "/api/v1/resources/mine", headers=old_token).status_code == 403


def test_owned_resources_block_demotion_without_partial_status_change(accounts):
    accounts.repo.counts[accounts.lecturer.id] = 1
    result = patch_account(accounts, accounts.lecturer, {"role": "student", "is_active": False})
    assert result.status_code == 409 and "owns resources" in result.json()["detail"]
    assert accounts.lecturer.role == UserRole.LECTURER and accounts.lecturer.is_active


@pytest.mark.parametrize("payload", [{"role": "admin"}, {"email": "evil@example.edu"}, {"hashed_password": "evil"}, {}, {"role": None}, {"is_active": None}, {"is_active": "false"}])
def test_no_privilege_escalation_or_arbitrary_mutation(accounts, payload):
    assert patch_account(accounts, accounts.student, payload).status_code == 422
    assert accounts.student.role == UserRole.STUDENT


@pytest.mark.parametrize("target", ["admin", "other_admin"])
@pytest.mark.parametrize("payload", [{"role": "student"}, {"is_active": False}])
def test_all_admin_accounts_read_only_including_self(accounts, target, payload):
    assert patch_account(accounts, getattr(accounts, target), payload).status_code == 409
    assert getattr(accounts, target).is_active


@pytest.mark.parametrize("target", ["student", "lecturer"])
def test_deactivate_reactivate_login_and_existing_jwt(accounts, target):
    user = getattr(accounts, target)
    token = headers(user)
    accounts.repo.counts[user.id] = 2  # Deactivation does not remove ownership.
    assert patch_account(accounts, user, {"is_active": False}).status_code == 200
    assert api_request("GET", "/api/v1/auth/me", headers=token).status_code == 401
    credentials = {"username": user.email, "password": PASSWORD}
    assert api_request("POST", "/api/v1/auth/login", data=credentials).status_code == 401
    assert accounts.repo.owned_count(user.id) == 2
    assert patch_account(accounts, user, {"is_active": True}).status_code == 200
    assert api_request("POST", "/api/v1/auth/login", data=credentials).status_code == 200


def test_no_admin_creation_deletion_and_missing_account(accounts):
    assert api_request("POST", "/api/v1/admin/users", json={}, headers=headers(accounts.admin)).status_code == 405
    assert api_request("DELETE", f"/api/v1/admin/users/{accounts.student.id}", headers=headers(accounts.admin)).status_code == 405
    assert api_request("GET", "/api/v1/admin/users/999", headers=headers(accounts.admin)).status_code == 404
    assert api_request("PATCH", "/api/v1/admin/users/999", json={"is_active": False}, headers=headers(accounts.admin)).status_code == 404
