from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm

from app.api.dependencies import get_current_user, get_user_repository
from app.core.config import settings
from app.core.exceptions import DuplicateEmailError
from app.core.security import create_access_token
from app.models.user import User
from app.repositories.user import UserRepository
from app.schemas.auth import TokenResponse, UserRegister
from app.schemas.user import UserRead
from app.services.auth import AuthenticationService

router = APIRouter(prefix="/auth")


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register a student account",
)
def register(
    registration: UserRegister,
    users: Annotated[UserRepository, Depends(get_user_repository)],
) -> User:
    try:
        return AuthenticationService(users).register_student(registration)
    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        ) from exc


@router.post("/login", response_model=TokenResponse, summary="Sign in and receive an access token")
def login(
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
    users: Annotated[UserRepository, Depends(get_user_repository)],
) -> TokenResponse:
    user = AuthenticationService(users).authenticate(form.username, form.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return TokenResponse(
        access_token=create_access_token(user.id, user.role),
        expires_in=settings.access_token_expire_minutes * 60,
    )


@router.get("/me", response_model=UserRead, summary="Get the current authenticated user")
def read_current_user(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user

