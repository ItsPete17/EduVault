import pytest

from app.core.rate_limit import rate_limiter


@pytest.fixture(autouse=True)
def isolate_process_local_rate_limits():
    """Keep independent API tests from sharing process-local limiter state."""
    rate_limiter.clear()
    yield
    rate_limiter.clear()
