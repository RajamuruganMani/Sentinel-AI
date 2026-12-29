import time
import uuid
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from logging import getLogger

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.responses import Response

from app.api.v1.health import router as health_router
from app.observability.logging import configure_logging

request_id_context: ContextVar[str | None] = ContextVar("request_id", default=None)

configure_logging()
logger = getLogger("sentinel-api")

app = FastAPI(
    title="Sentinel AI",
    version="0.1.0",
)
app.include_router(health_router, prefix="/api/v1")


@app.middleware("http")
async def request_context(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    request_id_context.set(request_id)
    started = time.perf_counter()

    response = await call_next(request)
    duration_ms = round((time.perf_counter() - started) * 1000, 3)
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "HTTP request completed",
        extra={
            "event": "http_request",
            "request_id": request_id,
            "status": response.status_code,
            "duration_ms": duration_ms,
        },
    )
    return response


@app.exception_handler(Exception)
async def safe_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    del exc
    request_id = request_id_context.get() or str(uuid.uuid4())
    logger.info(
        "Unexpected request failure",
        extra={
            "event": "http_error",
            "request_id": request_id,
            "status": 500,
            "error_code": "INTERNAL_ERROR",
        },
    )
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected error occurred.",
                "request_id": request_id,
                "details": {},
            }
        },
    )
