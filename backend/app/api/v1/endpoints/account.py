from typing import Annotated
from fastapi import APIRouter, Depends, Request, Response, Query, HTTPException
from app.api.dependencies import get_current_user, get_identity_repository, require_roles
from app.core.enums import UserRole
from app.core.rate_limit import enforce_account_rate_limit
from app.core.config import settings
from app.models.user import User
from app.schemas.identity import (EmailInput, TokenInput, ResetPassword, PasswordChange, ProfileUpdate,
    Reauthenticate, LecturerRequestInput, LecturerRequestReview, LecturerRequestQuery, LecturerRequestRead)
from app.schemas.course import Page
from app.services.account import AccountService, NEUTRAL_MAIL
from app.services.email import get_email_provider
from app.services.sessions import SessionService, REFRESH_COOKIE, require_browser_origin, set_refresh_cookie, clear_refresh_cookie
from app.services.lecturer_requests import LecturerRequestService

router = APIRouter()
Actor = Annotated[User, Depends(get_current_user)]
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
Repo = Annotated[object, Depends(get_identity_repository)]
Limit = Annotated[None, Depends(enforce_account_rate_limit)]
Mail = Annotated[object, Depends(get_email_provider)]


@router.post("/auth/verification/resend")
def resend(data: EmailInput, repo: Repo, mail: Mail, _: Limit):
    AccountService(repo, mail).send_token(str(data.email), "verify_email")
    return NEUTRAL_MAIL


@router.post("/auth/verify-email")
def verify(data: TokenInput, repo: Repo, mail: Mail, _: Limit):
    AccountService(repo, mail).consume(data.token.get_secret_value(), "verify_email")
    return {"message": "Email verified. You can now sign in."}


@router.post("/auth/forgot-password")
def forgot(data: EmailInput, repo: Repo, mail: Mail, _: Limit):
    AccountService(repo, mail).send_token(str(data.email), "reset_password")
    return NEUTRAL_MAIL


@router.post("/auth/reset-password")
def reset(data: ResetPassword, repo: Repo, mail: Mail, response: Response, _: Limit):
    AccountService(repo, mail).consume(data.token.get_secret_value(), "reset_password", data.new_password.get_secret_value())
    clear_refresh_cookie(response)
    return {"message": "Password reset. Sign in again on each device."}


@router.post("/auth/refresh")
def refresh(request: Request, response: Response, repo: Repo, _: Limit):
    require_browser_origin(request)
    token, raw, session = SessionService(repo).refresh(request.cookies.get(REFRESH_COOKIE))
    set_refresh_cookie(response, raw, session)
    return token


@router.post("/auth/logout", status_code=204)
def logout(request: Request, response: Response, repo: Repo):
    require_browser_origin(request)
    from app.core.identity_security import token_digest
    raw = request.cookies.get(REFRESH_COOKIE)
    credential = repo.credential(token_digest(raw, "refresh")) if raw and len(raw) <= 200 else None
    session = repo.session(credential.session_id) if credential else None
    if session:
        repo.lock_user(session.user_id)
        repo.revoke_sessions(session.user_id, session_id=session.id)
        repo.save()
    clear_refresh_cookie(response)


@router.get("/account")
def profile(user: Actor, repo: Repo, mail: Mail):
    return AccountService(repo, mail).profile(user)


@router.patch("/account")
def update_profile(data: ProfileUpdate, user: Actor, repo: Repo, mail: Mail):
    return AccountService(repo, mail).update_profile(user, data)


@router.post("/account/password", status_code=204)
def change_password(data: PasswordChange, request: Request, user: Actor, repo: Repo, mail: Mail, _: Limit):
    AccountService(repo, mail).change_password(user, request.state.session_id, data)
    return Response(status_code=204)


@router.get("/account/sessions")
def sessions(request: Request, user: Actor, repo: Repo):
    return SessionService(repo).list(user, request.state.session_id)


@router.delete("/account/sessions/{session_id}", status_code=204)
def revoke_session(session_id: str, request: Request, response: Response, user: Actor, repo: Repo):
    SessionService(repo).revoke(user, request.state.session_id, target=session_id)
    if session_id == request.state.session_id:
        clear_refresh_cookie(response)


@router.post("/account/sessions/revoke-others", status_code=204)
def revoke_others(request: Request, user: Actor, repo: Repo):
    SessionService(repo).revoke(user, request.state.session_id, others=True)
    return Response(status_code=204)


@router.post("/account/sessions/revoke-all", status_code=204)
def revoke_all(request: Request, response: Response, user: Actor, repo: Repo):
    SessionService(repo).revoke(user, request.state.session_id)
    clear_refresh_cookie(response)


@router.post("/account/google/disconnect", status_code=204)
def unlink_google(data: Reauthenticate, request: Request, user: Actor, repo: Repo, mail: Mail, _: Limit):
    AccountService(repo, mail).unlink_google(user, request.state.session_id, data)
    return Response(status_code=204)


@router.get("/account/lecturer-requests", response_model=Page[LecturerRequestRead])
def my_requests(user: Actor, repo: Repo, query: Annotated[LecturerRequestQuery, Query()]):
    return LecturerRequestService(repo).list(user, query)


@router.post("/account/lecturer-requests", response_model=LecturerRequestRead, status_code=201)
def submit_request(data: LecturerRequestInput, user: Actor, repo: Repo, _: Limit):
    return LecturerRequestService(repo).submit(user, data)


@router.post("/account/lecturer-requests/{request_id}/cancel", status_code=204)
def cancel_request(request_id: int, user: Actor, repo: Repo):
    LecturerRequestService(repo).cancel(user, request_id)
    return Response(status_code=204)


@router.get("/admin/lecturer-requests", response_model=Page[LecturerRequestRead])
def admin_requests(user: Admin, repo: Repo, query: Annotated[LecturerRequestQuery, Query()]):
    return LecturerRequestService(repo).list(user, query, admin=True)


@router.post("/admin/lecturer-requests/{request_id}/review", response_model=LecturerRequestRead)
def review_request(request_id: int, data: LecturerRequestReview, user: Admin, repo: Repo):
    return LecturerRequestService(repo).review(user, request_id, data)


def manageable_account(repo, user_id):
    target = repo.lock_user(user_id)
    if not target:
        raise HTTPException(404, "Account not found.")
    if target.role == UserRole.ADMIN:
        raise HTTPException(409, "Administrator accounts are read-only here.")
    return target


@router.get("/admin/users/{user_id}/security")
def admin_security(user_id: int, user: Admin, repo: Repo, mail: Mail):
    target = repo.lock_user(user_id)
    if not target:
        raise HTTPException(404, "Account not found.")
    result = AccountService(repo, mail).profile(target)
    result["active_session_count"] = len(repo.sessions(target.id))
    return result


@router.post("/admin/users/{user_id}/revoke-sessions", status_code=204)
def admin_revoke(user_id: int, user: Admin, repo: Repo):
    target = manageable_account(repo, user_id)
    repo.revoke_sessions(target.id)
    repo.notify(target.id, "sessions_revoked")
    repo.save()
    return Response(status_code=204)


@router.post("/admin/users/{user_id}/send-password-reset")
def admin_reset(user_id: int, user: Admin, repo: Repo, mail: Mail, _: Limit):
    target = manageable_account(repo, user_id)
    AccountService(repo, mail).send_token(target.email, "reset_password")
    return NEUTRAL_MAIL
