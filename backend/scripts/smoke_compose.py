import argparse
import http.cookiejar
import json
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import (
    HTTPCookieProcessor,
    OpenerDirector,
    Request,
    build_opener,
)


def request(
    opener: OpenerDirector,
    method: str,
    url: str,
    origin: str,
    *,
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, bytes]:
    request_headers = {"Origin": origin}
    if headers:
        request_headers.update(headers)
    req = Request(url, data=body, method=method, headers=request_headers)
    try:
        with opener.open(req, timeout=10) as response:
            return response.status, response.read()
    except HTTPError as exc:
        return exc.code, exc.read()


def csrf(cookiejar: http.cookiejar.CookieJar) -> str:
    for cookie in cookiejar:
        if cookie.name == "sentinel_csrf" and cookie.value is not None:
            return cookie.value
    raise RuntimeError("CSRF cookie was not issued")


def login(
    opener: OpenerDirector,
    cookiejar: http.cookiejar.CookieJar,
    base_url: str,
    origin: str,
    email: str,
    password: str,
) -> str:
    status, body = request(
        opener,
        "POST",
        f"{base_url}/api/v1/auth/login",
        origin,
        body=json.dumps({"email": email, "password": password}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    if status != 200:
        response_text = body.decode("utf-8", "replace")
        raise RuntimeError(f"Login failed for {email}: HTTP {status}: {response_text}")
    return csrf(cookiejar)


def multipart(service_id: str, fixture: Path) -> tuple[bytes, str]:
    boundary = f"----sentinel-{uuid.uuid4().hex}"
    parts = [
        (b'Content-Disposition: form-data; name="service_id"', service_id.encode("utf-8")),
        (b'Content-Disposition: form-data; name="source"', b"fixture"),
        (b'Content-Disposition: form-data; name="source_timezone"', b"UTC"),
    ]
    data = bytearray()
    for name_header, value in parts:
        data.extend(f"--{boundary}\r\n".encode("ascii"))
        data.extend(name_header)
        data.extend(b"\r\n\r\n")
        data.extend(value)
        data.extend(b"\r\n")
    data.extend(f"--{boundary}\r\n".encode("ascii"))
    data.extend(
        f'Content-Disposition: form-data; name="file"; filename="{fixture.name}"\r\n'.encode()
    )
    data.extend(b"Content-Type: application/json\r\n\r\n")
    data.extend(fixture.read_bytes())
    data.extend(f"\r\n--{boundary}--\r\n".encode("ascii"))
    return bytes(data), f"multipart/form-data; boundary={boundary}"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:3000")
    parser.add_argument("--origin", default="http://localhost:3000")
    parser.add_argument("--admin-password")
    parser.add_argument("--developer-password")
    parser.add_argument("--viewer-password")
    parser.add_argument("--verify-persistence", action="store_true")
    parser.add_argument(
        "--fixture",
        default="fixtures/scenarios/SC-01/logs.jsonl",
    )
    args = parser.parse_args()

    cookiejar = http.cookiejar.CookieJar()
    opener = build_opener(HTTPCookieProcessor(cookiejar))

    status, body = request(
        opener,
        "GET",
        f"{args.base_url}/api/v1/health/ready",
        args.origin,
    )
    if status != 200:
        response_text = body.decode("utf-8", "replace")
        raise RuntimeError(f"API readiness failed: HTTP {status}: {response_text}")

    if args.verify_persistence:
        if not args.developer_password:
            raise RuntimeError("--developer-password is required for persistence verification")
        login(
            opener,
            cookiejar,
            args.base_url,
            args.origin,
            "developer@sentinel.local",
            args.developer_password,
        )
        status, body = request(
            opener,
            "GET",
            f"{args.base_url}/api/v1/logs?limit=200",
            args.origin,
        )
        if status != 200:
            response_text = body.decode("utf-8", "replace")
            raise RuntimeError(f"Post-restart log read failed: HTTP {status}: {response_text}")
        persisted = json.loads(body)
        if len(persisted["items"]) < 1:
            raise RuntimeError("Post-restart log read found no persisted synthetic events")
        print(json.dumps({
            "post_restart_persistence": "verified",
            "log_items": len(persisted["items"]),
        }, sort_keys=True))
        return 0

    if not args.admin_password or not args.developer_password or not args.viewer_password:
        raise RuntimeError("Admin, Developer and Viewer passwords are required")

    admin_csrf = login(
        opener,
        cookiejar,
        args.base_url,
        args.origin,
        "admin@sentinel.local",
        args.admin_password,
    )
    status, body = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/services",
        args.origin,
        body=json.dumps({
            "slug": "order-processing",
            "name": "Compose Synthetic Service",
            "environment": "fixture",
            "enabled": True,
        }).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-CSRF-Token": admin_csrf,
        },
    )
    if status != 201:
        response_text = body.decode("utf-8", "replace")
        raise RuntimeError(f"Service creation failed: HTTP {status}: {response_text}")
    service_id = json.loads(body)["id"]

    status, body = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/auth/logout",
        args.origin,
        body=b"{}",
        headers={"Content-Type": "application/json", "X-CSRF-Token": admin_csrf},
    )
    if status != 204:
        raise RuntimeError(f"Admin logout failed: HTTP {status}")

    developer_csrf = login(
        opener,
        cookiejar,
        args.base_url,
        args.origin,
        "developer@sentinel.local",
        args.developer_password,
    )
    fixture = Path(args.fixture)
    upload_body, content_type = multipart(service_id, fixture)
    status, body = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/logs/import",
        args.origin,
        body=upload_body,
        headers={
            "Content-Type": content_type,
            "X-CSRF-Token": developer_csrf,
            "Idempotency-Key": f"compose-smoke-{uuid.uuid4().hex}",
        },
    )
    if status != 202:
        response_text = body.decode("utf-8", "replace")
        raise RuntimeError(f"Developer import failed: HTTP {status}: {response_text}")
    import_result = json.loads(body)
    if import_result["accepted"] < 1 or import_result["duplicates"] != 0:
        detail_status, detail_body = request(
            opener,
            "GET",
            f"{args.base_url}/api/v1/ingestions/{import_result['batch_id']}",
            args.origin,
            headers={"X-CSRF-Token": developer_csrf},
        )
        raise RuntimeError(
            f"Unexpected import result: {import_result}; "
            f"batch detail HTTP {detail_status}: "
            f"{detail_body.decode('utf-8', 'replace')}"
        )

    duplicate_body, duplicate_content_type = multipart(service_id, fixture)
    duplicate_status, duplicate_response = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/logs/import",
        args.origin,
        body=duplicate_body,
        headers={
            "Content-Type": duplicate_content_type,
            "X-CSRF-Token": developer_csrf,
            "Idempotency-Key": f"compose-duplicate-{uuid.uuid4().hex}",
        },
    )
    if duplicate_status != 202:
        raise RuntimeError(
            f"Duplicate import failed: HTTP {duplicate_status}: "
            f"{duplicate_response.decode('utf-8', 'replace')}"
        )
    duplicate_result = json.loads(duplicate_response)
    if duplicate_result["accepted"] != 0 or duplicate_result["duplicates"] != 6:
        raise RuntimeError(f"Unexpected duplicate result: {duplicate_result}")

    now = datetime.now(timezone.utc)  # noqa: UP017 - Python 3.10 host compatibility
    incident_status, incident_body = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/incidents",
        args.origin,
        body=json.dumps({
            "service_id": service_id,
            "environment": "fixture",
            "title": "Compose synthetic incident",
            "severity": "P2",
            "window_start": (now - timedelta(minutes=5)).isoformat(),
            "window_end": now.isoformat(),
        }).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-CSRF-Token": developer_csrf,
            "Idempotency-Key": f"compose-incident-{uuid.uuid4().hex}",
        },
    )
    if incident_status != 201:
        raise RuntimeError(
            f"Incident creation failed: HTTP {incident_status}: "
            f"{incident_body.decode('utf-8', 'replace')}"
        )
    incident = json.loads(incident_body)
    incident_list_status, incident_list_body = request(
        opener,
        "GET",
        f"{args.base_url}/api/v1/incidents?limit=25",
        args.origin,
    )
    if incident_list_status != 200:
        raise RuntimeError(
            f"Incident listing failed: HTTP {incident_list_status}: "
            f"{incident_list_body.decode('utf-8', 'replace')}"
        )
    incident_list = json.loads(incident_list_body)
    if not any(item["id"] == incident["id"] for item in incident_list["items"]):
        raise RuntimeError("Created incident was not present in the incident list")

    status, body = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/auth/logout",
        args.origin,
        body=b"{}",
        headers={"Content-Type": "application/json", "X-CSRF-Token": developer_csrf},
    )
    if status != 204:
        raise RuntimeError(f"Developer logout failed: HTTP {status}")

    unauthenticated = http.cookiejar.CookieJar()
    unauth_opener = build_opener(HTTPCookieProcessor(unauthenticated))
    unauth_status, _ = request(
        unauth_opener,
        "POST",
        f"{args.base_url}/api/v1/logs/import",
        args.origin,
        body=b"",
        headers={"Idempotency-Key": "unauthenticated-smoke"},
    )
    if unauth_status not in {401, 403}:
        raise RuntimeError(f"Unauthenticated import unexpectedly returned HTTP {unauth_status}")

    viewer_csrf = login(
        opener,
        cookiejar,
        args.base_url,
        args.origin,
        "viewer@sentinel.local",
        args.viewer_password,
    )
    upload_body, content_type = multipart(service_id, fixture)
    viewer_status, _ = request(
        opener,
        "POST",
        f"{args.base_url}/api/v1/logs/import",
        args.origin,
        body=upload_body,
        headers={
            "Content-Type": content_type,
            "X-CSRF-Token": viewer_csrf,
            "Idempotency-Key": f"viewer-smoke-{uuid.uuid4().hex}",
        },
    )
    if viewer_status != 403:
        raise RuntimeError(f"Viewer import unexpectedly returned HTTP {viewer_status}")

    print(json.dumps({
        "health": "ready",
        "service_created": True,
        "import": import_result,
        "duplicates": duplicate_result,
        "incident_created": incident["id"],
        "unauthenticated_import": "denied",
        "viewer_import": "denied",
        "login_logout": "verified",
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"SMOKE_FAILURE: {exc}", file=sys.stderr)
        raise SystemExit(1) from None
