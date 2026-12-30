import argparse
import getpass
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
) -> None:
    password = prompt_password(display_name)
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

    admin_email = prompt_email("Admin", args.admin_email)
    developer_email = prompt_email("Developer", args.developer_email)
    viewer_email = prompt_email("Viewer", args.viewer_email)

    with SessionLocal() as db:
        create_or_update(
            db,
            email=admin_email,
            display_name="Local Administrator",
            role=UserRole.ADMIN,
        )
        create_or_update(
            db,
            email=developer_email,
            display_name="Local Developer",
            role=UserRole.DEVELOPER,
        )
        create_or_update(
            db,
            email=viewer_email,
            display_name="Local Viewer",
            role=UserRole.VIEWER,
        )


if __name__ == "__main__":
    main()
