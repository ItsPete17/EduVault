"""Scoped media cookies contain no normal JWT or refresh secret; URLs are public IDs."""
import base64
import hashlib
import json
import re
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from app.core.config import settings
from app.core.identity_security import utcnow
from app.services.resource_file import ResourceFileService

MEDIA_COOKIE = "eduvault_media"


def media_cipher():
    key = hashlib.sha256(("eduvault:media:v1:" + settings.secret_key).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def issue_media_cookie(session_id, user_id, resource_id, file_id):
    return media_cipher().encrypt(json.dumps([session_id, user_id, resource_id, file_id]).encode()).decode()


def read_media_cookie(raw, resource_id, file_id, users):
    try:
        if not raw or len(raw) > 1024:
            raise ValueError
        session_id, user_id, rid, fid = json.loads(media_cipher().decrypt(raw.encode(), ttl=settings.media_cookie_seconds))
        if (rid, fid) != (resource_id, file_id):
            raise ValueError
    except (InvalidToken, ValueError, TypeError, UnicodeError):
        raise HTTPException(401, "Video authorization expired. Reopen the player.") from None
    user, session = users.get_by_id(user_id), users.get_session(session_id)
    if (not user or not user.is_active or user.email_verified_at is None or not session
        or session.user_id != user.id or session.revoked_at is not None or session.expires_at <= utcnow()):
        raise HTTPException(401, "Video session is no longer available.")
    return user


def single_range(value: str | None, size: int):
    """Inclusive range; malformed/multipart/unsatisfiable all use controlled 416."""
    if value is None:
        return 0, size, False
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", value) if len(value) <= 100 else None
    failure = HTTPException(416, "Requested byte range is unavailable.", headers={
        "Content-Range": f"bytes */{size}", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store"})
    if not match or not any(match.groups()) or size <= 0:
        raise failure
    first, last = match.groups()
    if not first:
        suffix = int(last)
        if suffix <= 0:
            raise failure
        start, end = max(0, size - suffix), size - 1
    else:
        start, end = int(first), min(int(last), size - 1) if last else size - 1
        if start >= size or start > end:
            raise failure
    return start, end - start + 1, True


def authorized_video(service: ResourceFileService, user, resource_id, file_id):
    resource = service._get_resource(resource_id)
    service._require_download_access(resource, user)
    file = service._get_attachment(resource_id, file_id)
    if file.extension != "mp4" or file.mime_type != "video/mp4":
        raise HTTPException(422, "Only MP4 attachments support playback.")
    return file
