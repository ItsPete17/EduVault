"""Small opaque-token helpers; OIDC cryptography is delegated to maintained libraries."""
import hashlib
import secrets
from datetime import datetime, timezone


def utcnow():
    return datetime.now(timezone.utc)


def random_token():
    return secrets.token_urlsafe(32)


def token_digest(raw, purpose):
    return hashlib.sha256((purpose + ":" + raw).encode("utf-8")).hexdigest()


def device_label(user_agent):
    """Coarse display label only; never retain raw UA, IP, or fingerprint data."""
    value = (user_agent or "")[:1000].lower()
    browser = next((label for key, label in (("edg/", "Edge"), ("firefox/", "Firefox"), ("chrome/", "Chrome"), ("safari/", "Safari")) if key in value), "Browser")
    platform = next((label for key, label in (("android", "Android"), ("iphone", "iOS"), ("ipad", "iOS"), ("windows", "Windows"), ("macintosh", "macOS"), ("linux", "Linux")) if key in value), "Device")
    return f"{browser} on {platform}"
