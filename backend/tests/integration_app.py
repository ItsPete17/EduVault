"""Test-only FastAPI entry point for browser authentication verification."""

from app.api.dependencies import get_user_repository
from app.main import app
from tests.fakes import InMemoryUserRepository

repository = InMemoryUserRepository()
app.dependency_overrides[get_user_repository] = lambda: repository

