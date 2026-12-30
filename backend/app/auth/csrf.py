import secrets
from typing import Annotated, Any

from fastapi import Header, Request
from fastapi.exceptions import HTTPException

from app.auth.cookies import CSRF_COOKIE
from app.auth.schemas import APIErrorResponse
from app.config import get_settings

CSRF_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    403: {
        "model": APIErrorResponse,
        "description": "CSRF token or request origin is missing or invalid.",
    }
}


def check_origin(request: Request) -> None:
    settings = get_settings()
    origin = request.headers.get("origin")
    if origin is not None and origin.rstrip("/") != settings.same_origin.rstrip("/"):
        raise HTTPException(
            status_code=403,
            detail={
                "code": "CSRF_INVALID",
                "message": "The request origin is not allowed.",
                "details": {},
            },
        )
    if origin is None:
        raise HTTPException(
            status_code=403,
            detail={
                "code": "CSRF_INVALID",
                "message": "An Origin header is required for this request.",
                "details": {},
            },
        )


def require_csrf(
    request: Request,
    csrf_header: Annotated[
        str | None,
        Header(
            alias="X-CSRF-Token",
            description=(
                "Enter the value of this session's sentinel_csrf cookie. "
                "The header must match the cookie sent with the request."
            ),
        ),
    ] = None,
) -> None:
    check_origin(request)
    cookie = request.cookies.get(CSRF_COOKIE)
    if not cookie or not csrf_header or not secrets.compare_digest(cookie, csrf_header):
        raise HTTPException(
            status_code=403,
            detail={
                "code": "CSRF_INVALID",
                "message": "A valid CSRF token is required.",
                "details": {},
            },
        )
