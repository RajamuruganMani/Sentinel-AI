import argparse
import getpass
import os
from datetime import UTC, datetime

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth.passwords import hash_password
from app.db import SessionLocal
from app.domain.models import RefreshSession, User, UserRole


def prompt_password(label: str) -> str:
    while True:
        password = getpass.getpass(f"{label} password (minimum 12 characters): ")
        confirmation = getpass.getpass(f"Confirm {label} password: ")
        if password != confirmation:
            print("Passwords do not match. Try again.")
            continue
        if len(password) < 12:
            print("Password must be at least 12 characters.")
            continue
        return password


def prompt_email(label: str, default: str) -> str:
    entered = input(f"{label} email [{default}]: ").strip()
    return (entered or default).lower()


def create_or_update(
    db: Session,
    *,
    email: str,
    display_name: str,
    role: UserRole,
    password: str,
) -> None:
    user = db.scalar(select(User).where(User.email == email))
    if user:
        user.password_hash = hash_password(password)
        user.display_name = display_name
        user.role = role
        user.is_active = True
        user.token_version += 1
        user.updated_at = datetime.now(UTC)
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
        print(f"Updated {role.value} account: {email}")
    else:
        user = User(
            email=email,
            display_name=display_name,
            password_hash=hash_password(password),
            role=role,
            is_active=True,
        )
        db.add(user)
        print(f"Created {role.value} account: {email}")
    db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Bootstrap local Sentinel AI Admin, Developer and Viewer accounts."
    )
    parser.add_argument(
        "--admin-email",
        default="admin@sentinel.local",
    )
    parser.add_argument(
        "--developer-email",
        default="developer@sentinel.local",
    )
    parser.add_argument(
        "--viewer-email",
        default="viewer@sentinel.local",
    )
    args = parser.parse_args()

    admin_email = os.environ.get("BOOTSTRAP_ADMIN_EMAIL")
    developer_email = os.environ.get("BOOTSTRAP_DEVELOPER_EMAIL")
    viewer_email = os.environ.get("BOOTSTRAP_VIEWER_EMAIL")

    if admin_email is None:
        admin_email = prompt_email("Admin", args.admin_email)
    else:
        admin_email = admin_email.strip().lower()
    if developer_email is None:
        developer_email = prompt_email("Developer", args.developer_email)
    else:
        developer_email = developer_email.strip().lower()
    if viewer_email is None:
        viewer_email = prompt_email("Viewer", args.viewer_email)
    else:
        viewer_email = viewer_email.strip().lower()

    admin_password = os.environ.get("BOOTSTRAP_ADMIN_PASSWORD")
    developer_password = os.environ.get("BOOTSTRAP_DEVELOPER_PASSWORD")
    viewer_password = os.environ.get("BOOTSTRAP_VIEWER_PASSWORD")

    if any(value is not None for value in (
        admin_password,
        developer_password,
        viewer_password,
    )) and not all(value is not None for value in (
        admin_password,
        developer_password,
        viewer_password,
    )):
        raise SystemExit("Set all three BOOTSTRAP_*_PASSWORD values or use interactive prompting.")

    if admin_password is not None:
        passwords = (admin_password, developer_password, viewer_password)
        if any(len(password) < 12 for password in passwords if password is not None):
            raise SystemExit("Bootstrap passwords must contain at least 12 characters.")
    else:
        admin_password = prompt_password("Local Administrator")
        developer_password = prompt_password("Local Developer")
        viewer_password = prompt_password("Local Viewer")

    assert admin_password is not None
    assert developer_password is not None
    assert viewer_password is not None

    with SessionLocal() as db:
        create_or_update(
            db,
            email=admin_email,
            display_name="Local Administrator",
            role=UserRole.ADMIN,
            password=admin_password,
        )
        create_or_update(
            db,
            email=developer_email,
            display_name="Local Developer",
            role=UserRole.DEVELOPER,
            password=developer_password,
        )
        create_or_update(
            db,
            email=viewer_email,
            display_name="Local Viewer",
            role=UserRole.VIEWER,
            password=viewer_password,
        )


if __name__ == "__main__":
    main()
