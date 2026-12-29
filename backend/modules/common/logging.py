from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime
from typing import Any

from modules.common.context import get_log_context

SENSITIVE_KEY_PATTERN = re.compile(
    r"(password|passwd|secret|token|authorization|cookie|csrf|totp|recovery_code|api_key|private_key)",
    re.IGNORECASE,
)
BEARER_PATTERN = re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)
KV_SECRET_PATTERN = re.compile(
    r"(password|secret|token|totp_secret|recovery_code|refresh_token|access_token)\s*[:=]\s*['\"]?([^\s,'\"&}]+)",
    re.IGNORECASE,
)


def redact_value(value: Any) -> Any:
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            if SENSITIVE_KEY_PATTERN.search(str(k)):
                cleaned[str(k)] = "[REDACTED]"
            else:
                cleaned[str(k)] = redact_value(v)
        return cleaned
    if isinstance(value, list):
        return [redact_value(item) for item in value]
    if isinstance(value, tuple):
        return tuple(redact_value(item) for item in value)
    if isinstance(value, str):
        redacted = BEARER_PATTERN.sub(r"\1[REDACTED]", value)
        redacted = KV_SECRET_PATTERN.sub(r"\1=[REDACTED]", redacted)
        return redacted
    return value


class SensitiveDataRedactionFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_value(record.msg)
        if record.args:
            record.args = redact_value(record.args)
        for attr in ("extra_data", "payload", "metadata"):
            if hasattr(record, attr):
                setattr(record, attr, redact_value(getattr(record, attr)))
        return True


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        ctx = get_log_context()
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_value(record.getMessage()),
            "request_id": ctx["request_id"],
            "actor_user_id": ctx["actor_user_id"],
            "institute_id": ctx["institute_id"],
        }
        if hasattr(record, "extra_data"):
            payload["extra"] = redact_value(record.extra_data)
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)
