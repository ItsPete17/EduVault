"""Development-only private filesystem mail. Never a public HTTP outbox."""
import json
import logging
import os
from pathlib import Path
from typing import Protocol
from uuid import uuid4
from fastapi import HTTPException
from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailProvider(Protocol):
    def deliver(self, recipient: str, purpose: str, link: str) -> None: ...


class DevelopmentEmailProvider:
    def __init__(self, directory: Path):
        self.directory = directory

    def deliver(self, recipient, purpose, link):
        if settings.app_env not in {"development", "test"}:
            raise RuntimeError("Development email is disabled")
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        # O_EXCL and random server names prevent replacement of existing files.
        name = self.directory / (uuid4().hex + ".json")
        descriptor = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as message:
            json.dump({"recipient": recipient, "purpose": purpose, "link": link}, message)
        logger.info("Development mail delivered to private outbox", extra={"event": "mail_delivered"})


class DisabledEmailProvider:
    def deliver(self, recipient, purpose, link):
        raise HTTPException(503, "Account email delivery is not configured.")


def get_email_provider() -> EmailProvider:
    if settings.email_backend == "development" and settings.app_env in {"development", "test"}:
        return DevelopmentEmailProvider(settings.email_outbox_path)
    return DisabledEmailProvider()
