import pytest
from pydantic import ValidationError

from app.config import Settings


def test_mock_is_default_and_zero_cost() -> None:
    settings = Settings(
        llm_provider="mock",
        zero_cost_mode=True,
        allow_local_fallback=False,
    )

    assert settings.llm_provider == "mock"
    assert settings.zero_cost_mode is True


def test_paid_fallback_is_rejected() -> None:
    with pytest.raises(ValidationError):
        Settings(
            llm_provider="mock",
            zero_cost_mode=True,
            allow_local_fallback=True,
        )


def test_groq_requires_free_confirmation_opt_in_and_key() -> None:
    with pytest.raises(ValidationError):
        Settings(
            llm_provider="groq",
            zero_cost_mode=True,
            groq_api_key=None,
            groq_free_tier_confirmed=False,
            groq_remote_synthetic_opt_in=False,
        )


def test_database_settings_are_environment_compatible() -> None:
    settings = Settings(
        llm_provider="mock",
        database_url="postgresql+psycopg://test:test@127.0.0.1:5432/sentinel",
        database_pool_size=5,
        database_max_overflow=5,
        database_pool_timeout_seconds=30,
    )

    assert settings.database_url.startswith("postgresql+psycopg://")
    assert settings.database_pool_size == 5


def test_auth_settings_are_typed_and_bounded() -> None:
    settings = Settings(
        llm_provider="mock",
        jwt_secret="test-only-secret-that-is-at-least-32-bytes",
        jwt_issuer="sentinel-test",
        jwt_audience="sentinel-test-ui",
        access_token_minutes=15,
        refresh_token_days=7,
        cookie_secure=False,
    )

    assert settings.jwt_issuer == "sentinel-test"
    assert settings.jwt_audience == "sentinel-test-ui"
    assert settings.access_token_minutes == 15
    assert settings.refresh_token_days == 7
