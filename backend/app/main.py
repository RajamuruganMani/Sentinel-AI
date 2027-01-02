import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from contextvars import ContextVar
from logging import getLogger

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.responses import Response

from app.api.v1.admin import router as admin_router
from app.api.v1.auth import router as auth_router
from app.api.v1.health import router as health_router
from app.api.v1.incidents import router as incident_router
from app.api.v1.logs import router as logs_router
from app.auth.session_generation import rotate_session_generation
from app.observability.logging import configure_logging

request_id_context: ContextVar[str | None] = ContextVar("request_id", default=None)

configure_logging()
logger = getLogger("sentinel-api")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    rotate_session_generation()
    yield


app = FastAPI(
    title="Sentinel AI",
    version="0.1.0",
    lifespan=lifespan,
)
app.include_router(health_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
app.include_router(incident_router, prefix="/api/v1")
app.include_router(logs_router, prefix="/api/v1")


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


@app.exception_handler(HTTPException)
async def http_error_handler(request: Request, exc: HTTPException) -> JSONResponse:
    del request
    request_id = request_id_context.get() or str(uuid.uuid4())
    detail = exc.detail
    if isinstance(detail, dict):
        code = str(detail.get("code", "HTTP_ERROR"))
        message = str(detail.get("message", "The request could not be completed."))
        raw_details = detail.get("details", {})
        details: dict[str, object] = raw_details if isinstance(raw_details, dict) else {}
    else:
        code = "HTTP_ERROR"
        message = str(detail)
        details = {}
    headers = exc.headers or {}
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "request_id": request_id,
                "details": details,
            }
        },
        headers=headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    del request
    request_id = request_id_context.get() or str(uuid.uuid4())
    safe_errors: list[dict[str, object]] = []
    for error in exc.errors():
        safe_error: dict[str, object] = {}
        for key, value in error.items():
            if key == "ctx" and isinstance(value, dict):
                safe_error[key] = {ctx_key: str(ctx_value) for ctx_key, ctx_value in value.items()}
            elif isinstance(value, str | int | float | bool | list | dict | type(None)):
                safe_error[key] = value
            else:
                safe_error[key] = str(value)
        safe_errors.append(safe_error)
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "The request body or parameters are invalid.",
                "request_id": request_id,
                "details": {"errors": safe_errors},
            }
        },
    )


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
