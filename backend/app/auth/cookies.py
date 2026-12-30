import secrets

from fastapi import Request, Response

ACCESS_COOKIE = "sentinel_access"
REFRESH_COOKIE = "sentinel_refresh"
CSRF_COOKIE = "sentinel_csrf"


def set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    secure: bool,
    access_minutes: int = 15,
    refresh_days: int = 7,
) -> str:
    csrf_token = secrets.token_urlsafe(32)
    response.set_cookie(
        ACCESS_COOKIE,
        access_token,
        max_age=access_minutes * 60,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh_token,
        max_age=refresh_days * 24 * 60 * 60,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE,
        csrf_token,
        max_age=refresh_days * 24 * 60 * 60,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )
    return csrf_token


def clear_auth_cookies(response: Response) -> None:
    for name in (ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE):
        response.delete_cookie(name, path="/", samesite="lax")


def get_csrf_token(request: Request) -> str | None:
    return request.cookies.get(CSRF_COOKIE)
