from collections import defaultdict, deque
from collections.abc import Callable
from threading import Lock
import time

from fastapi import Request

from app.core.exceptions import TooManyRequestsException


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by scope + client identifier."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= max_requests:
                raise TooManyRequestsException(
                    f"Vượt quá giới hạn {max_requests} yêu cầu trong {window_seconds} giây. Vui lòng thử lại sau."
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


def _extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def rate_limit(scope: str, *, max_requests: int, window_seconds: int) -> Callable[[Request], None]:
    """Build a FastAPI dependency enforcing per-IP sliding-window rate limits."""

    def _limiter(request: Request) -> None:
        client_ip = _extract_client_ip(request)
        rate_limiter.check(f"{scope}:{client_ip}", max_requests=max_requests, window_seconds=window_seconds)

    return _limiter
