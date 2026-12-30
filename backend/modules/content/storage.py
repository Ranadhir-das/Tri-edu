from __future__ import annotations

import os
import re
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from django.conf import settings

from modules.common.exceptions import DomainError

TENANT_KEY_RE = re.compile(
    r"^t/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/\d{4}/\d{2}/[0-9a-f-]{36}\.[a-z0-9]{1,8}$"
)


def generate_tenant_storage_key(*, institute_id: UUID, year: int, month: int, extension: str) -> str:
    clean_ext = re.sub(r"[^a-z0-9]", "", extension.lower().lstrip("."))[:8]
    if not clean_ext:
        raise DomainError("Invalid file extension.", code="invalid_file_type")
    key = f"t/{institute_id}/{year:04d}/{month:02d}/{uuid4()}.{clean_ext}"
    validate_storage_key(key, institute_id)
    return key


def validate_storage_key(storage_key: str, institute_id: UUID) -> None:
    if not TENANT_KEY_RE.match(storage_key):
        raise DomainError("Invalid private storage key format.", code="invalid_storage_key")
    expected_prefix = f"t/{institute_id}/"
    if not storage_key.startswith(expected_prefix):
        raise DomainError(
            "Cross-tenant storage key substitution is forbidden.",
            code="tenant_access_denied",
            status_code=403,
        )


def sanitize_display_filename(raw_name: str) -> str:
    # Strip any path components, control chars, or traversal attempts
    base = raw_name.replace("\\", "/").split("/")[-1].strip()
    if ".." in raw_name or "\x00" in raw_name:
        raise DomainError("Path traversal or null byte in filename rejected.", code="invalid_filename")
    cleaned = re.sub(r"[^\w.\- ()]", "_", base)[:180].strip(".")
    if not cleaned:
        raise DomainError("Filename is empty after sanitization.", code="invalid_filename")
    return cleaned


class PrivateStorageAdapter(ABC):
    backend_name: str = "abstract"

    @abstractmethod
    def put_bytes(self, storage_key: str, data: bytes, content_type: str) -> None: ...

    @abstractmethod
    def read_bytes(self, storage_key: str) -> bytes: ...

    @abstractmethod
    def delete(self, storage_key: str) -> None: ...

    @abstractmethod
    def exists(self, storage_key: str) -> bool: ...


class PrivateLocalStorageAdapter(PrivateStorageAdapter):
    """Non-public local filesystem storage adapter strictly restricted to development/testing."""

    backend_name = "LOCAL_PRIVATE"

    def __init__(self, root_dir: Path | None = None) -> None:
        if getattr(settings, "DJANGO_ENV", "production") not in {"development", "test"}:
            raise DomainError(
                "Local filesystem private storage is forbidden outside development/testing.",
                code="storage_misconfigured",
                status_code=500,
            )
        self.root_dir = (root_dir or Path(settings.PRIVATE_MEDIA_ROOT)).resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, storage_key: str) -> Path:
        if not TENANT_KEY_RE.match(storage_key):
            raise DomainError("Unsafe storage key.", code="invalid_storage_key")
        target = (self.root_dir / storage_key).resolve()
        try:
            target.relative_to(self.root_dir)
        except ValueError as exc:
            raise DomainError("Storage path traversal blocked.", code="invalid_storage_key") from exc
        return target

    def put_bytes(self, storage_key: str, data: bytes, content_type: str) -> None:
        path = self._safe_path(storage_key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = path.with_suffix(path.suffix + ".tmp")
        with open(tmp_path, "wb") as fh:
            fh.write(data)
        os.replace(tmp_path, path)

    def read_bytes(self, storage_key: str) -> bytes:
        path = self._safe_path(storage_key)
        if not path.is_file():
            raise DomainError("Private file object not found in storage.", code="resource_not_found", status_code=404)
        return path.read_bytes()

    def delete(self, storage_key: str) -> None:
        path = self._safe_path(storage_key)
        if path.is_file():
            path.unlink()

    def exists(self, storage_key: str) -> bool:
        return self._safe_path(storage_key).is_file()


class S3CompatibleStorageAdapter(PrivateStorageAdapter):
    """S3-compatible private object storage contract (fail-closed until S3/MinIO is configured)."""

    backend_name = "S3_PRIVATE"

    def __init__(self) -> None:
        self.bucket = getattr(settings, "PRIVATE_S3_BUCKET", "")
        self.endpoint_url = getattr(settings, "PRIVATE_S3_ENDPOINT_URL", "")
        self.region = getattr(settings, "PRIVATE_S3_REGION", "ap-south-1")
        self.access_key_id = getattr(settings, "PRIVATE_S3_ACCESS_KEY_ID", "")
        self.secret_access_key = getattr(settings, "PRIVATE_S3_SECRET_ACCESS_KEY", "")
        self.sse_mode = getattr(settings, "PRIVATE_S3_SSE_MODE", "AES256")
        if not self.bucket:
            raise DomainError(
                "S3 private storage bucket is not configured.",
                code="storage_unavailable",
                status_code=503,
            )

    def _client(self) -> object:
        try:
            import importlib

            boto3 = importlib.import_module("boto3")
        except ImportError as exc:
            raise DomainError(
                "boto3 is not installed for S3 private storage operations.",
                code="storage_unavailable",
                status_code=503,
            ) from exc
        kwargs: dict[str, object] = {"region_name": self.region}
        if self.endpoint_url:
            kwargs["endpoint_url"] = self.endpoint_url
            botocore_config = importlib.import_module("botocore.config")
            kwargs["config"] = botocore_config.Config(s3={"addressing_style": "path"})
        if self.access_key_id and self.secret_access_key:
            kwargs["aws_access_key_id"] = self.access_key_id
            kwargs["aws_secret_access_key"] = self.secret_access_key
        return boto3.client("s3", **kwargs)

    def put_bytes(self, storage_key: str, data: bytes, content_type: str) -> None:
        client: Any = self._client()
        put_kwargs: dict[str, Any] = {
            "Bucket": self.bucket,
            "Key": storage_key,
            "Body": data,
            "ContentType": content_type,
        }
        if self.sse_mode and self.sse_mode.lower() != "none":
            put_kwargs["ServerSideEncryption"] = self.sse_mode
        client.put_object(**put_kwargs)

    def read_bytes(self, storage_key: str) -> bytes:
        client: Any = self._client()
        obj = client.get_object(Bucket=self.bucket, Key=storage_key)
        return bytes(obj["Body"].read())

    def delete(self, storage_key: str) -> None:
        client: Any = self._client()
        client.delete_object(Bucket=self.bucket, Key=storage_key)

    def exists(self, storage_key: str) -> bool:
        try:
            client: Any = self._client()
            client.head_object(Bucket=self.bucket, Key=storage_key)
            return True
        except Exception:
            return False


def get_private_storage() -> PrivateStorageAdapter:
    backend = getattr(settings, "PRIVATE_STORAGE_BACKEND", "local").lower()
    if backend == "s3":
        return S3CompatibleStorageAdapter()
    if backend == "local":
        return PrivateLocalStorageAdapter()
    raise DomainError(f"Unsupported private storage backend: {backend}", code="storage_misconfigured", status_code=500)
