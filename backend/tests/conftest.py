import pytest

from app.core.rate_limit import rate_limiter


@pytest.fixture(autouse=True)
def _reset_rate_limiter_per_test() -> None:
    """Keep sliding-window rate limits isolated across test cases."""
    rate_limiter.reset()
