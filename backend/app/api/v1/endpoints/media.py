from typing import Annotated
from fastapi import APIRouter, Depends, Request, Response, HTTPException
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user, get_user_repository, get_resource_repository, get_resource_file_repository, get_storage_service
from app.api.v1.endpoints.resource_files import get_service, content_disposition
from app.core.config import settings
from app.core.identity_security import utcnow
from app.db.session import get_db
from app.models.user import User
from app.repositories.media import MediaRepository
from app.schemas.media import MediaProgressInput, MediaProgressRead
from app.services.media import MEDIA_COOKIE, authorized_video, issue_media_cookie, read_media_cookie, single_range
from app.services.sessions import cookie_secure, require_browser_origin
from app.services.assistant import enforce_learning_limit

router = APIRouter(prefix="/resources/{resource_id}/files/{file_id}")


def file_service(resources=Depends(get_resource_repository), files=Depends(get_resource_file_repository), storage=Depends(get_storage_service)):
    return get_service(resources, files, storage)


@router.post("/stream-session")
def create_stream_session(resource_id: int, file_id: int, request: Request, response: Response,
    user: Annotated[User, Depends(get_current_user)], service=Depends(file_service)):
    require_browser_origin(request)
    enforce_learning_limit(user.id, "media-credential", 30)
    file = authorized_video(service, user, resource_id, file_id)
    if not service.storage.exists(file.storage_path):
        raise HTTPException(404, "Attachment file is unavailable.")
    path = f"{settings.api_v1_prefix}/resources/{resource_id}/files/{file_id}/stream"
    response.set_cookie(MEDIA_COOKIE, issue_media_cookie(request.state.session_id, user.id, resource_id, file_id),
        path=path, max_age=settings.media_cookie_seconds, httponly=True, secure=cookie_secure(), samesite="lax")
    response.headers["Cache-Control"] = "private, no-store"
    return {"stream_path": path, "expires_in": settings.media_cookie_seconds}


@router.get("/stream")
def stream_video(resource_id: int, file_id: int, request: Request,
    users=Depends(get_user_repository), service=Depends(file_service)):
    if request.headers.get("origin"):
        require_browser_origin(request)
    if request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(403, "Same-site video playback is required.")
    user = read_media_cookie(request.cookies.get(MEDIA_COOKIE), resource_id, file_id, users)
    file = authorized_video(service, user, resource_id, file_id)
    try:
        size = service.storage.get_size(file.storage_path)
        start, length, partial = single_range(request.headers.get("range"), size)
        chunks = service.storage.open_range(file.storage_path, start, length)
    except FileNotFoundError:
        raise HTTPException(404, "Attachment file is unavailable.") from None
    headers = {"Accept-Ranges": "bytes", "Content-Length": str(length), "Cache-Control": "private, no-store",
        "Content-Disposition": content_disposition(file.original_filename, "mp4", disposition="inline")}
    if partial:
        headers["Content-Range"] = f"bytes {start}-{start + length - 1}/{size}"
    return StreamingResponse(chunks, status_code=206 if partial else 200, media_type="video/mp4",
        headers=headers, background=BackgroundTask(chunks.close))


@router.get("/progress", response_model=MediaProgressRead | None)
def read_progress(resource_id: int, file_id: int, user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)], service=Depends(file_service)):
    authorized_video(service, user, resource_id, file_id)
    return MediaRepository(db).get(user.id, file_id)


@router.put("/progress", response_model=MediaProgressRead)
def update_progress(resource_id: int, file_id: int, data: MediaProgressInput,
    user: Annotated[User, Depends(get_current_user)], db: Annotated[Session, Depends(get_db)], service=Depends(file_service)):
    authorized_video(service, user, resource_id, file_id)
    enforce_learning_limit(user.id, "media-progress", 120)
    return MediaRepository(db).save(user.id, file_id, data, utcnow())
