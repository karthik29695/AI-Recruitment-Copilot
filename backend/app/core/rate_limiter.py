"""
Thread-safe in-memory sliding-window rate limiter for FastAPI routes and LLM calls.
Protects backend endpoints against accidental frontend loops, bursts, and token exhaustion.
"""

from collections import deque
import threading
import time
from typing import Deque, Dict, Tuple

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings


AI_ROUTE_MARKERS = (
    "/analysis",
    "/evaluate",
    "/skill-gap",
    "/generate-questions",
    "/interview/questions/generate",
    "/answer",
    "/voice/sessions/",
    "/voice/transcribe",
    "/generate-mix",
    "/respond",
    "/upload_jd",
    "/upload_resume",
    "/apply",
)


class SlidingWindowRateLimiter:
    """Thread-safe sliding-window rate limiter keyed by an arbitrary string."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: Dict[str, Deque[float]] = {}

    def check(self, key: str, max_calls: int, window_seconds: int) -> Tuple[bool, int, int]:
        """
        Attempt to consume 1 slot for `key` within `window_seconds`.
        Returns (allowed, remaining, retry_after_seconds).
        """
        if max_calls <= 0:
            return False, 0, window_seconds

        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            dq = self._buckets.get(key)
            if dq is None:
                dq = deque()
                self._buckets[key] = dq

            while dq and dq[0] <= cutoff:
                dq.popleft()

            if len(dq) >= max_calls:
                oldest = dq[0]
                retry_after = max(1, int(window_seconds - (now - oldest)) + 1)
                return False, 0, retry_after

            dq.append(now)
            remaining = max(0, max_calls - len(dq))

            # Periodic lightweight cleanup of idle buckets
            if len(self._buckets) > 1000:
                stale_keys = [k for k, q in self._buckets.items() if not q or q[-1] <= cutoff]
                for sk in stale_keys:
                    del self._buckets[sk]

            return True, remaining, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


http_rate_limiter = SlidingWindowRateLimiter()


def _client_identifier(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        ip = forwarded.split(",")[0].strip()
    elif request.client and request.client.host:
        ip = request.client.host
    else:
        ip = "unknown"

    auth_header = request.headers.get("authorization", "")
    token_suffix = auth_header[-16:] if len(auth_header) >= 16 else ""
    return f"{ip}:{token_suffix}" if token_suffix else ip


def _is_ai_route(path: str) -> bool:
    return any(marker in path for marker in AI_ROUTE_MARKERS)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Apply sliding-window limits to API requests, with tighter guards on AI/LLM routes."""

    EXEMPT_PATHS = {"/", "/health", "/docs", "/redoc", "/openapi.json"}

    async def dispatch(self, request: Request, call_next):
        if not settings.RATE_LIMIT_ENABLED:
            return await call_next(request)

        if request.method == "OPTIONS" or request.url.path in self.EXEMPT_PATHS:
            return await call_next(request)

        path = request.url.path
        client_id = _client_identifier(request)
        is_ai = _is_ai_route(path)

        if is_ai:
            max_calls = settings.RATE_LIMIT_AI_PER_MIN
            bucket_key = f"ai:{client_id}:{path}"
        else:
            max_calls = settings.RATE_LIMIT_GENERAL_PER_MIN
            bucket_key = f"gen:{client_id}"

        allowed, remaining, retry_after = http_rate_limiter.check(
            key=bucket_key,
            max_calls=max_calls,
            window_seconds=60,
        )

        if not allowed:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": (
                        f"Rate limit exceeded ({max_calls} requests/minute for this endpoint). "
                        f"Please wait {retry_after}s before retrying."
                    ),
                    "retry_after_seconds": retry_after,
                },
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": str(max_calls),
                    "X-RateLimit-Remaining": "0",
                },
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(max_calls)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        return response
