import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from http.cookies import SimpleCookie

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth.cookies import ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE
from app.auth.passwords import hash_password, verify_password
from app.auth.session_generation import rotate_session_generation
from app.config import get_settings
from app.db import Base, get_db
from app.domain.models import RefreshSession, User, UserRole
from app.main import app

ORIGIN = "http://localhost:3000"


@pytest.fixture
def auth_test_context() -> Iterator[tuple[TestClient, sessionmaker[Session]]]:
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, class_=Session, expire_on_commit=False)

    def override_get_db() -> Iterator[Session]:
        with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    get_settings.cache_clear()
    with TestClient(app) as client:
        yield client, session_factory
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def create_user(
    session_factory: sessionmaker[Session],
    *,
    email: str,
    password: str,
    role: UserRole,
    is_active: bool = True,
) -> User:
    with session_factory() as db:
        user = User(
            email=email,
            display_name=email.split("@")[0],
            password_hash=hash_password(password),
            role=role,
            is_active=is_active,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user


def login(
    client: TestClient,
    email: str,
    password: str,
) -> None:
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 200


def test_password_hashing_is_argon2_and_verifies() -> None:
    password_hash = hash_password("A-strong-test-password")

    assert password_hash.startswith("$argon2")
    assert verify_password("A-strong-test-password", password_hash)
    assert not verify_password("wrong-password", password_hash)


def test_successful_login_and_me(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions, email="admin@test.local", password="Admin-Test-Password!", role=UserRole.ADMIN
    )

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@test.local", "password": "Admin-Test-Password!"},
        headers={"Origin": ORIGIN},
    )

    assert response.status_code == 200
    assert response.json()["user"]["email"] == "admin@test.local"
    assert "sentinel_access" in client.cookies
    assert "sentinel_refresh" in client.cookies
    assert CSRF_COOKIE in client.cookies

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["role"] == "ADMIN"


def test_access_and_refresh_rejected_after_backend_restart(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions,
        email="restart@test.local",
        password="Restart-Test-Password!",
        role=UserRole.ADMIN,
    )
    login(client, "restart@test.local", "Restart-Test-Password!")
    old_refresh = client.cookies.get(REFRESH_COOKIE)
    csrf = client.cookies.get(CSRF_COOKIE)
    assert old_refresh and csrf

    rotate_session_generation()

    assert client.get("/api/v1/auth/me").status_code == 401
    refresh = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": ORIGIN, "X-CSRF-Token": csrf},
    )
    assert refresh.status_code == 401
    assert refresh.json()["error"]["code"] == "SESSION_RESTARTED"

    login(client, "restart@test.local", "Restart-Test-Password!")
    assert client.get("/api/v1/auth/me").status_code == 200


def test_existing_access_and_refresh_without_generation_are_rejected(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    user = create_user(
        sessions,
        email="legacy@test.local",
        password="Legacy-Test-Password!",
        role=UserRole.DEVELOPER,
    )
    settings = get_settings()
    family = uuid.uuid4()
    now = datetime.now(UTC)
    legacy_claims = {
        "sub": str(user.id),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=15)).timestamp()),
        "jti": str(uuid.uuid4()),
        "sid": str(family),
        "tv": user.token_version,
        "role": user.role.value,
    }
    client.cookies.set(
        "sentinel_access",
        jwt.encode(legacy_claims, settings.jwt_secret, algorithm="HS256"),
    )
    assert client.get("/api/v1/auth/me").status_code == 401

    refresh_token = "legacy-refresh-token"
    with sessions() as db:
        from app.auth.tokens import hash_refresh_token

        db.add(
            RefreshSession(
                user_id=user.id,
                token_digest=hash_refresh_token(refresh_token),
                token_family=family,
                session_generation=None,
                expires_at=datetime.now(UTC) + timedelta(days=7),
            )
        )
        db.commit()
    client.cookies.set(REFRESH_COOKIE, refresh_token)
    csrf = client.cookies.get(CSRF_COOKIE)
    if csrf is None:
        client.cookies.set(CSRF_COOKIE, "legacy-csrf")
        csrf = "legacy-csrf"
    response = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": ORIGIN, "X-CSRF-Token": csrf},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "SESSION_RESTARTED"


def test_incorrect_email_or_password(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions, email="viewer@test.local", password="Viewer-Test-Password!", role=UserRole.VIEWER
    )

    bad_email = client.post(
        "/api/v1/auth/login",
        json={"email": "missing@test.local", "password": "Viewer-Test-Password!"},
        headers={"Origin": ORIGIN},
    )
    bad_password = client.post(
        "/api/v1/auth/login",
        json={"email": "viewer@test.local", "password": "incorrect-password"},
        headers={"Origin": ORIGIN},
    )

    assert bad_email.status_code == 401
    assert bad_password.status_code == 401
    assert bad_email.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_expired_and_invalid_jwt(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    user = create_user(
        sessions,
        email="expired@test.local",
        password="Expired-Test-Password!",
        role=UserRole.DEVELOPER,
    )
    settings = get_settings()
    family = uuid.uuid4()
    now = datetime.now(UTC)
    claims = {
        "sub": str(user.id),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": int((now - timedelta(minutes=20)).timestamp()),
        "exp": int((now - timedelta(minutes=5)).timestamp()),
        "jti": str(uuid.uuid4()),
        "sid": str(family),
        "tv": user.token_version,
        "role": user.role.value,
    }
    expired = jwt.encode(claims, settings.jwt_secret, algorithm="HS256")
    client.cookies.set("sentinel_access", expired)
    assert client.get("/api/v1/auth/me").status_code == 401

    client.cookies.set("sentinel_access", "not-a-jwt")
    assert client.get("/api/v1/auth/me").status_code == 401


def test_refresh_rotation_and_reuse(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions,
        email="refresh@test.local",
        password="Refresh-Test-Password!",
        role=UserRole.DEVELOPER,
    )
    login(client, "refresh@test.local", "Refresh-Test-Password!")
    old_refresh = client.cookies.get(REFRESH_COOKIE)
    csrf = client.cookies.get(CSRF_COOKIE)
    assert old_refresh and csrf

    response = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": ORIGIN, "X-CSRF-Token": csrf},
    )
    assert response.status_code == 200
    new_refresh = client.cookies.get(REFRESH_COOKIE)
    assert new_refresh
    assert new_refresh != old_refresh

    client.cookies.set(REFRESH_COOKIE, old_refresh)
    reuse_csrf = client.cookies.get(CSRF_COOKIE)
    assert reuse_csrf
    reuse = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": ORIGIN, "X-CSRF-Token": reuse_csrf},
    )
    assert reuse.status_code == 401
    assert reuse.json()["error"]["code"] == "REFRESH_REUSE"
    assert client.get("/api/v1/auth/me").status_code == 401


def test_logout_revokes_session(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions, email="logout@test.local", password="Logout-Test-Password!", role=UserRole.VIEWER
    )
    login_response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "logout@test.local",
            "password": "Logout-Test-Password!",
        },
        headers={"Origin": ORIGIN},
    )
    assert login_response.status_code == 200
    original_cookies = SimpleCookie()
    for header in login_response.headers.get_list("set-cookie"):
        original_cookies.load(header)

    csrf = client.cookies.get(CSRF_COOKIE)
    assert csrf

    response = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": ORIGIN, "X-CSRF-Token": csrf},
    )
    assert response.status_code == 204
    cleared_cookies = SimpleCookie()
    for header in response.headers.get_list("set-cookie"):
        cleared_cookies.load(header)

    expected_names = {ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE}
    assert set(original_cookies) == expected_names
    assert set(cleared_cookies) == expected_names
    for name in expected_names:
        original = original_cookies[name]
        cleared = cleared_cookies[name]
        assert cleared["max-age"] == "0"
        assert cleared["path"] == original["path"] == "/"
        assert cleared["domain"] == original["domain"]
        assert name not in client.cookies
    assert client.get("/api/v1/auth/me").status_code == 401


def test_disabled_account(auth_test_context: tuple[TestClient, sessionmaker[Session]]) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions,
        email="disabled@test.local",
        password="Disabled-Test-Password!",
        role=UserRole.DEVELOPER,
        is_active=False,
    )
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "disabled@test.local", "password": "Disabled-Test-Password!"},
        headers={"Origin": ORIGIN},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "ACCOUNT_DISABLED"


def test_csrf_and_origin_protection(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions, email="csrf@test.local", password="Csrf-Test-Password!", role=UserRole.ADMIN
    )
    login(client, "csrf@test.local", "Csrf-Test-Password!")

    csrf_cookie = client.cookies.get(CSRF_COOKIE)
    assert csrf_cookie
    missing_origin = client.post(
        "/api/v1/auth/refresh",
        headers={"X-CSRF-Token": csrf_cookie},
    )
    assert missing_origin.status_code == 403
    assert missing_origin.json()["error"]["code"] == "CSRF_INVALID"

    missing_header = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": ORIGIN},
    )
    assert missing_header.status_code == 403
    assert missing_header.json()["error"]["code"] == "CSRF_INVALID"

    invalid_header = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": ORIGIN, "X-CSRF-Token": "invalid"},
    )
    assert invalid_header.status_code == 403
    assert invalid_header.json()["error"]["code"] == "CSRF_INVALID"

    bad_origin = client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "https://evil.example", "X-CSRF-Token": "bad"},
    )
    assert bad_origin.status_code == 403


def test_openapi_documents_csrf_header_and_error_response() -> None:
    with TestClient(app) as client:
        response = client.get("/openapi.json")
    assert response.status_code == 200
    schema = response.json()
    paths = (
        ("/api/v1/auth/refresh", "post"),
        ("/api/v1/auth/logout", "post"),
        ("/api/v1/admin/users", "post"),
        ("/api/v1/admin/users/{user_id}", "patch"),
    )

    for path, method in paths:
        operation = schema["paths"][path][method]
        csrf_header = next(
            parameter
            for parameter in operation["parameters"]
            if parameter["in"] == "header" and parameter["name"] == "X-CSRF-Token"
        )
        assert "sentinel_csrf" in csrf_header["description"]
        assert "403" in operation["responses"]
        response_schema = operation["responses"]["403"]["content"]["application/json"]["schema"]
        assert response_schema["$ref"].endswith("/APIErrorResponse")


def test_admin_only_and_role_permissions(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions,
        email="admin-role@test.local",
        password="Admin-Role-Password!",
        role=UserRole.ADMIN,
    )
    create_user(
        sessions,
        email="developer-role@test.local",
        password="Developer-Role-Password!",
        role=UserRole.DEVELOPER,
    )
    create_user(
        sessions,
        email="viewer-role@test.local",
        password="Viewer-Role-Password!",
        role=UserRole.VIEWER,
    )

    login(client, "viewer-role@test.local", "Viewer-Role-Password!")
    assert client.get("/api/v1/admin/users").status_code == 403
    client.cookies.clear()

    login(client, "developer-role@test.local", "Developer-Role-Password!")
    assert client.get("/api/v1/admin/users").status_code == 403
    client.cookies.clear()

    login(client, "admin-role@test.local", "Admin-Role-Password!")
    csrf = client.cookies.get(CSRF_COOKIE)
    assert csrf
    assert client.get("/api/v1/admin/users").status_code == 200
    created = client.post(
        "/api/v1/admin/users",
        json={
            "email": "created@test.local",
            "display_name": "Created User",
            "password": "Created-User-Password!",
            "role": "VIEWER",
        },
        headers={"Origin": ORIGIN, "X-CSRF-Token": csrf},
    )
    assert created.status_code == 201
    created_id = created.json()["id"]
    patched = client.patch(
        f"/api/v1/admin/users/{created_id}",
        json={"role": "DEVELOPER", "is_active": False},
        headers={"Origin": ORIGIN, "X-CSRF-TOKEN": csrf},
    )
    assert patched.status_code == 200
    assert patched.json()["role"] == "DEVELOPER"
    assert patched.json()["is_active"] is False


def test_login_rate_limiting(
    auth_test_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, sessions = auth_test_context
    create_user(
        sessions,
        email="limited@test.local",
        password="Limited-Test-Password!",
        role=UserRole.VIEWER,
    )
    responses = [
        client.post(
            "/api/v1/auth/login",
            json={"email": "limited@test.local", "password": "wrong-password"},
            headers={"Origin": ORIGIN},
        )
        for _ in range(6)
    ]
    assert responses[-1].status_code == 429


def test_unauthorized_access(auth_test_context: tuple[TestClient, sessionmaker[Session]]) -> None:
    client, _sessions = auth_test_context
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"
