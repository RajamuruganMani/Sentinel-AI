import hashlib
import json
import re
from datetime import UTC, datetime
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.observability.logging import redact

LogFormat = Literal["jsonl", "text"]
ALLOWED_LEVELS = {"TRACE", "DEBUG", "INFO", "WARN", "WARNING", "ERROR", "FATAL"}
TEXT_PATTERN = re.compile(
    r"^(?P<timestamp>\S+) (?P<level>[A-Za-z]+) "
    r"(?P<logger>\S+) - (?P<message>.*)$"
)


def parse_source_timezone(value: str) -> ZoneInfo:
    try:
        return ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError("source_timezone must be a valid IANA timezone") from None


def normalize_level(value: object) -> str:
    level = str(value).strip().upper()
    if level not in ALLOWED_LEVELS:
        raise ValueError("Unsupported log level")
    if level == "WARNING":
        return "WARN"
    return level


def parse_timestamp(value: object, timezone: ZoneInfo) -> datetime:
    text = str(value).strip()
    if not text:
        raise ValueError("Timestamp is required")
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("Timestamp must be ISO 8601") from None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone)
    return parsed.astimezone(UTC)


def stable_key(source: str, normalized: dict[str, object]) -> str:
    canonical = json.dumps(normalized, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(f"{source}:{canonical}".encode()).hexdigest()


def normalized_fingerprint(
    level: str,
    logger: str,
    message: str,
    trace_id: str | None,
) -> str:
    canonical = json.dumps(
        {
            "level": level,
            "logger": logger,
            "message": message,
            "trace_id": trace_id,
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    return f"sha256:{hashlib.sha256(canonical.encode('utf-8')).hexdigest()}"


def redact_message(value: object) -> str:
    redacted = redact(str(value))
    return redacted if isinstance(redacted, str) else str(redacted)


def parse_jsonl_line(
    line: bytes,
    line_number: int,
    source_timezone: ZoneInfo,
) -> tuple[dict[str, object], str]:
    del line_number
    try:
        record = json.loads(line.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("Malformed UTF-8 JSON") from exc
    if not isinstance(record, dict):
        raise ValueError("JSON Lines rows must be objects")

    level = normalize_level(record.get("level"))
    logger = str(record.get("logger", "")).strip()
    message = str(record.get("message", "")).strip()
    if not logger or not message:
        raise ValueError("logger and message are required")

    timestamp = parse_timestamp(record.get("timestamp"), source_timezone)
    trace_id_value = record.get("trace_id")
    trace_id = str(trace_id_value).strip() if trace_id_value is not None else None
    attributes_value = record.get("attributes", {})
    if not isinstance(attributes_value, dict):
        raise ValueError("attributes must be an object")
    if record.get("request_id") is not None:
        attributes_value = dict(attributes_value)
        attributes_value.setdefault("request_id", str(record["request_id"]))

    redacted_attributes = redact(attributes_value)
    if not isinstance(redacted_attributes, dict):
        raise ValueError("Redacted attributes must be an object")
    redacted_message = redact_message(message)
    normalized: dict[str, object] = {
        "timestamp": timestamp.isoformat(),
        "level": level,
        "logger": logger,
        "message": redacted_message,
        "trace_id": trace_id,
        "attributes": redacted_attributes,
    }
    key_value = record.get("source_event_key") or record.get("event_id")
    key = (
        str(key_value).strip()
        if key_value is not None
        else stable_key(
            str(record.get("source", "upload")),
            normalized,
        )
    )
    if not key:
        key = stable_key("upload", normalized)
    return normalized, key


def parse_text_line(
    line: bytes,
    line_number: int,
    source_timezone: ZoneInfo,
) -> tuple[dict[str, object], str]:
    del line_number
    try:
        text = line.decode("utf-8").strip()
    except UnicodeDecodeError as exc:
        raise ValueError("Malformed UTF-8 text") from exc
    if not text:
        raise ValueError("Blank text lines are not log events")
    match = TEXT_PATTERN.match(text)
    if not match:
        raise ValueError("Text log line does not match the documented fixture format")

    level = normalize_level(match.group("level"))
    timestamp = parse_timestamp(match.group("timestamp"), source_timezone)
    logger = match.group("logger").strip()
    message = match.group("message").strip()
    trace_match = re.search(r"\btrace_id=([A-Za-z0-9._:-]+)", message)
    request_match = re.search(r"\brequest_id=([A-Za-z0-9._:-]+)", message)
    attributes: dict[str, object] = {}
    if trace_match:
        attributes["trace_id"] = trace_match.group(1)
    if request_match:
        attributes["request_id"] = request_match.group(1)

    redacted_attributes = redact(attributes)
    if not isinstance(redacted_attributes, dict):
        raise ValueError("Redacted attributes must be an object")
    redacted_message = redact_message(message)
    trace_id = str(attributes.get("trace_id")) if "trace_id" in attributes else None
    normalized: dict[str, object] = {
        "timestamp": timestamp.isoformat(),
        "level": level,
        "logger": logger,
        "message": redacted_message,
        "trace_id": trace_id,
        "attributes": redacted_attributes,
    }
    key = stable_key("text", normalized)
    return normalized, key
