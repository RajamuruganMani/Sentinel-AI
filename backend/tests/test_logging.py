from app.observability.logging import redact


def test_redaction_masks_sensitive_keys_and_values() -> None:
    value = {
        "api_key": "sk-private",
        "authorization": "Bearer abc.def",
        "message": "password=super-secret",
        "nested": [{"cookie": "session=abc"}],
    }

    result = redact(value)

    assert result["api_key"] == "[REDACTED]"
    assert result["authorization"] == "[REDACTED]"
    assert "[REDACTED]" in str(result["message"])
    assert result["nested"][0]["cookie"] == "[REDACTED]"
