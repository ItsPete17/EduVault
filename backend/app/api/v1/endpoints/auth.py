from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm

from app.api.dependencies import get_current_user, get_user_repository, get_identity_repository
from app.services.account import AccountService
from app.services.email import get_email_provider
from app.services.sessions import SessionService, set_refresh_cookie, require_browser_origin
from app.core.security import verify_password
from app.core.config import settings
from app.core.exceptions import DuplicateEmailError
from app.core.rate_limit import enforce_auth_rate_limit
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
    repo: Annotated[object, Depends(get_identity_repository)],
    mail: Annotated[object, Depends(get_email_provider)],
    users: Annotated[UserRepository, Depends(get_user_repository)],
    _: Annotated[None, Depends(enforce_auth_rate_limit)],
) -> User:
    try:
        if settings.email_backend == "disabled":
            raise HTTPException(503, "Account email delivery is not configured.")
        user = AuthenticationService(users).register_student(registration)
        AccountService(repo, mail).send_token(user.email, "verify_email")
        return user
    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Unable to create an account with these details",
        ) from exc


@router.post("/login", response_model=TokenResponse, summary="Sign in and receive an access token")
def login(
    request: Request,
    response: Response,
    repo: Annotated[object, Depends(get_identity_repository)],
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
    users: Annotated[UserRepository, Depends(get_user_repository)],
    _: Annotated[None, Depends(enforce_auth_rate_limit)],
    remember_me: Annotated[bool, Form()] = False,
) -> TokenResponse:
    if request.headers.get("origin"):
        require_browser_origin(request)
    user = None
    if len(form.username) <= 320 and len(form.password) <= 128:
        user = AuthenticationService(users).authenticate(form.username, form.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = repo.lock_user(user.id)
    if not user.is_active or not verify_password(form.password, user.hashed_password):
        raise HTTPException(401, "Invalid email or password.")
    if user.email_verified_at is None:
        raise HTTPException(403, detail={"code": "verification_required", "message": "Email verification required."})
    token, raw, session = SessionService(repo).issue(user, remember_me, request.headers.get("user-agent", ""))
    set_refresh_cookie(response, raw, session)
    return token


@router.get("/me", response_model=UserRead, summary="Get the current authenticated user")
def read_current_user(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user
