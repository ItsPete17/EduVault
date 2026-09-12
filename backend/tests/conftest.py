import pytest

from app.core.rate_limit import rate_limiter
from app.services.email import get_email_provider
from app.main import app


@pytest.fixture(autouse=True)
def captured_mail():
    class Mail:
        messages = []

        def deliver(self, recipient, purpose, link):
            self.messages.append({"recipient": recipient, "purpose": purpose, "link": link})

    mail = Mail()
    app.dependency_overrides[get_email_provider] = lambda: mail
    yield mail
    app.dependency_overrides.pop(get_email_provider, None)


@pytest.fixture(autouse=True)
def isolate_process_local_rate_limits():
    """Keep independent API tests from sharing process-local limiter state."""
    rate_limiter.clear()
    yield
    rate_limiter.clear()
