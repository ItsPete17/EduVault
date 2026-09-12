from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from app.api.dependencies import get_identity_repository, get_optional_current_user
from app.core.config import settings
from app.core.exceptions import ConflictError
from app.core.rate_limit import enforce_account_rate_limit
from app.schemas.identity import GoogleStart
from app.services.google_identity import GoogleIdentityService, get_google_provider, OAUTH_COOKIE
from app.services.sessions import cookie_secure, require_browser_origin, set_refresh_cookie

router = APIRouter(prefix="/auth/google")
Repo = Annotated[object, Depends(get_identity_repository)]
Provider = Annotated[object, Depends(get_google_provider)]
Limit = Annotated[None, Depends(enforce_account_rate_limit)]


@router.get("/config")
def config():
    return {"enabled": GoogleIdentityService.configured()}


@router.post("/start")
async def start(data: GoogleStart, request: Request, response: Response, repo: Repo, provider: Provider,
                user: Annotated[object, Depends(get_optional_current_user)], _: Limit):
    require_browser_origin(request)
    url, context = await GoogleIdentityService(repo, provider).start(data, user, getattr(request.state, "session_id", None))
    response.set_cookie(OAUTH_COOKIE, context, max_age=600, httponly=True, secure=cookie_secure(),
                        samesite="lax", path=settings.api_v1_prefix + "/auth/google")
    return {"authorization_url": url}


@router.get("/callback")
async def callback(request: Request, repo: Repo, provider: Provider, _: Limit,
                   state: str = Query(default="", max_length=200),
                   code: str = Query(default="", max_length=4096),
                   error: str | None = Query(default=None, max_length=200)):
    result, session = "failed", None
    if not error and state and code:
        try:
            result, session = await GoogleIdentityService(repo, provider).callback(
                state, code, request.cookies.get(OAUTH_COOKIE), request.headers.get("user-agent", ""))
        except HTTPException as failure:
            result = "existing_account" if failure.status_code == 409 else "failed"
        except ConflictError:
            result = "existing_account"
    # Fixed target and result allowlist: no arbitrary return URL or tokens in URLs.
    response = RedirectResponse(settings.frontend_url + "/auth/callback?result=" + result, status_code=303)
    response.delete_cookie(OAUTH_COOKIE, path=settings.api_v1_prefix + "/auth/google",
                           secure=cookie_secure(), httponly=True, samesite="lax")
    response.headers["Cache-Control"] = "no-store"
    if session:
        set_refresh_cookie(response, *session)
    return response
