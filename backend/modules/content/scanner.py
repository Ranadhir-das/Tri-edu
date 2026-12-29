from __future__ import annotations

import hashlib
import io
import socket
import struct
import zipfile
from abc import ABC, abstractmethod
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from django.conf import settings

from modules.common.exceptions import DomainError

# Strict allowlist of safe educational file formats (never executable or active HTML/JS/SVG)
ALLOWED_FILE_TYPES: dict[str, tuple[str, ...]] = {
    "application/pdf": ("pdf",),
    "image/png": ("png",),
    "image/jpeg": ("jpg", "jpeg"),
    "image/webp": ("webp",),
    "text/plain": ("txt",),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ("docx",),
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ("pptx",),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ("xlsx",),
}

FORBIDDEN_EXTENSIONS = frozenset(
    {
        "exe",
        "dll",
        "bat",
        "cmd",
        "ps1",
        "sh",
        "js",
        "mjs",
        "cjs",
        "html",
        "htm",
        "svg",
        "php",
        "py",
        "rb",
        "jar",
        "apk",
        "msi",
        "scr",
        "vbs",
        "com",
    }
)

# Zip-bomb protection limits for OOXML documents
MAX_ZIP_ENTRIES = 500
MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MB
MAX_ZIP_COMPRESSION_RATIO = 40.0


@dataclass(frozen=True)
class BinaryValidationResult:
    valid: bool
    detected_content_type: str
    extension: str
    size_bytes: int
    sha256_checksum: str
    rejection_reason: str = ""


def _inspect_ooxml_zip(data: bytes, expected_ext: str) -> tuple[bool, str]:
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ZIP_ENTRIES:
                return False, f"Archive entry limit exceeded ({len(infos)} > {MAX_ZIP_ENTRIES})."
            total_uncompressed = 0
            names: list[str] = []
            for info in infos:
                if ".." in info.filename or info.filename.startswith(("/", "\\")):
                    return False, "Archive contains unsafe path traversal entry."
                if info.flag_bits & 0x1:
                    return False, "Encrypted archives are not permitted."
                total_uncompressed += info.file_size
                if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
                    return False, "Archive decompressed size exceeds safety threshold (potential zip bomb)."
                if info.compress_size > 0 and (info.file_size / info.compress_size) > MAX_ZIP_COMPRESSION_RATIO:
                    return False, "Archive compression ratio exceeds safety threshold (potential zip bomb)."
                names.append(info.filename)

            required_prefix = {"docx": "word/", "pptx": "ppt/", "xlsx": "xl/"}.get(expected_ext, "")
            if required_prefix and not any(n.startswith(required_prefix) for n in names):
                return False, f"ZIP archive does not contain valid {expected_ext.upper()} structure."
            return True, ""
    except zipfile.BadZipFile:
        return False, "Malformed ZIP/OOXML container."


def detect_and_validate_binary(
    *,
    filename: str,
    declared_content_type: str,
    data: bytes,
    max_bytes: int | None = None,
) -> BinaryValidationResult:
    limit = max_bytes if max_bytes is not None else int(getattr(settings, "FILE_UPLOAD_MAX_BYTES", 25 * 1024 * 1024))
    size_bytes = len(data)
    checksum = hashlib.sha256(data).hexdigest()

    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if not ext or ext in FORBIDDEN_EXTENSIONS:
        return BinaryValidationResult(
            valid=False,
            detected_content_type="application/octet-stream",
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason=f"Unsupported or executable file extension '.{ext}'.",
        )
    if size_bytes == 0:
        return BinaryValidationResult(
            valid=False,
            detected_content_type="application/octet-stream",
            extension=ext,
            size_bytes=0,
            sha256_checksum=checksum,
            rejection_reason="Empty files are not permitted.",
        )
    if size_bytes > limit:
        return BinaryValidationResult(
            valid=False,
            detected_content_type="application/octet-stream",
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason=f"File exceeds maximum size limit ({limit} bytes).",
        )

    # Reject executable & script magic bytes immediately regardless of declared MIME/extension
    head = data[:64]
    if (
        head.startswith(b"MZ")
        or head.startswith(b"\x7fELF")
        or head.startswith(b"\xfe\xed\xfa")
        or head.startswith(b"\xcf\xfa\xed\xfe")
        or head.startswith(b"#!")
    ):
        return BinaryValidationResult(
            valid=False,
            detected_content_type="application/x-executable",
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason="Executable or script binary signature rejected.",
        )
    lower_head = head.lstrip().lower()
    if lower_head.startswith((b"<html", b"<!doctype html", b"<script", b"<svg", b"<?php")):
        return BinaryValidationResult(
            valid=False,
            detected_content_type="text/html",
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason="Active HTML/SVG/script content is forbidden.",
        )

    # Magic-byte signature detection
    detected = ""
    if data.startswith(b"%PDF-"):
        detected = "application/pdf"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        detected = "image/png"
    elif data.startswith(b"\xff\xd8\xff"):
        detected = "image/jpeg"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        detected = "image/webp"
    elif data.startswith(b"PK\x03\x04") and ext in {"docx", "pptx", "xlsx"}:
        ok, zip_err = _inspect_ooxml_zip(data, ext)
        if not ok:
            return BinaryValidationResult(
                valid=False,
                detected_content_type="application/zip",
                extension=ext,
                size_bytes=size_bytes,
                sha256_checksum=checksum,
                rejection_reason=zip_err,
            )
        ext_to_mime = {
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }
        detected = ext_to_mime[ext]
    elif ext == "txt":
        if b"\x00" in data:
            return BinaryValidationResult(
                valid=False,
                detected_content_type="application/octet-stream",
                extension=ext,
                size_bytes=size_bytes,
                sha256_checksum=checksum,
                rejection_reason="Binary NUL bytes rejected in text/plain upload.",
            )
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            return BinaryValidationResult(
                valid=False,
                detected_content_type="application/octet-stream",
                extension=ext,
                size_bytes=size_bytes,
                sha256_checksum=checksum,
                rejection_reason="Text upload is not valid UTF-8.",
            )
        detected = "text/plain"

    if not detected or detected not in ALLOWED_FILE_TYPES:
        return BinaryValidationResult(
            valid=False,
            detected_content_type=detected or "application/octet-stream",
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason="Unrecognized or disallowed file binary signature.",
        )

    allowed_exts = ALLOWED_FILE_TYPES[detected]
    if ext not in allowed_exts:
        return BinaryValidationResult(
            valid=False,
            detected_content_type=detected,
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason=f"Extension '.{ext}' does not match detected content signature '{detected}'.",
        )

    norm_declared = declared_content_type.split(";")[0].strip().lower()
    if norm_declared and norm_declared != detected:
        return BinaryValidationResult(
            valid=False,
            detected_content_type=detected,
            extension=ext,
            size_bytes=size_bytes,
            sha256_checksum=checksum,
            rejection_reason=f"Declared MIME '{norm_declared}' conflicts with detected binary signature '{detected}'.",
        )

    return BinaryValidationResult(
        valid=True,
        detected_content_type=detected,
        extension=ext,
        size_bytes=size_bytes,
        sha256_checksum=checksum,
    )


@dataclass(frozen=True)
class ScanVerdict:
    scanner_name: str
    scanner_version: str
    verdict: str  # CLEAN | QUARANTINED | REJECTED | ERROR
    detail: str


class MalwareScannerAdapter(ABC):
    @abstractmethod
    def scan(self, data: bytes, filename: str) -> ScanVerdict: ...


class StrictQuarantineScanner(MalwareScannerAdapter):
    """Fail-closed fallback when no real AV daemon (e.g. ClamAV) is connected.

    NEVER falsely marks user uploads CLEAN. Holds verified binary files in QUARANTINED status
    until scanned by an external engine or released through audited security review.
    """

    def scan(self, data: bytes, filename: str) -> ScanVerdict:
        return ScanVerdict(
            scanner_name="STRICT_QUARANTINE_FALLBACK",
            scanner_version="1.0",
            verdict="QUARANTINED",
            detail=(
                "No external antivirus daemon configured on this host; file held in QUARANTINED "
                "state fail-closed (not downloadable until scanned or explicitly approved by security review)."
            ),
        )


class ClamAVDaemonScanner(MalwareScannerAdapter):
    """Real ClamAV clamd TCP zINSTREAM scanner adapter."""

    def __init__(self, host: str, port: int = 3310, timeout: float = 15.0) -> None:
        self.host = host
        self.port = port
        self.timeout = timeout

    def scan(self, data: bytes, filename: str) -> ScanVerdict:
        try:
            with socket.create_connection((self.host, self.port), timeout=self.timeout) as sock:
                sock.sendall(b"zINSTREAM\0")
                chunk_size = 65536
                for offset in range(0, len(data), chunk_size):
                    chunk = data[offset : offset + chunk_size]
                    sock.sendall(struct.pack("!I", len(chunk)) + chunk)
                sock.sendall(struct.pack("!I", 0))
                reply = sock.recv(4096).decode("utf-8", errors="replace").strip("\x00\r\n ")
        except OSError as exc:
            return ScanVerdict(
                scanner_name="CLAMAV_DAEMON",
                scanner_version="unknown",
                verdict="QUARANTINED",
                detail=f"ClamAV daemon unreachable (fail-closed quarantine): {exc}",
            )

        if reply.endswith("OK"):
            return ScanVerdict(
                scanner_name="CLAMAV_DAEMON",
                scanner_version="clamd",
                verdict="CLEAN",
                detail=reply,
            )
        if "FOUND" in reply:
            return ScanVerdict(
                scanner_name="CLAMAV_DAEMON",
                scanner_version="clamd",
                verdict="REJECTED",
                detail=f"Malware signature detected: {reply}",
            )
        return ScanVerdict(
            scanner_name="CLAMAV_DAEMON",
            scanner_version="clamd",
            verdict="QUARANTINED",
            detail=f"Unexpected scanner response (fail-closed): {reply}",
        )


_TEST_SCANNER_OVERRIDE: MalwareScannerAdapter | None = None


@contextmanager
def override_scanner_for_tests(adapter: MalwareScannerAdapter) -> Iterator[None]:
    """Test-only hook for exercising deterministic ClamAV clean/infected verdicts."""
    if getattr(settings, "DJANGO_ENV", "production") != "test":
        raise DomainError("Scanner override is restricted strictly to automated tests.", status_code=500)
    global _TEST_SCANNER_OVERRIDE
    prev = _TEST_SCANNER_OVERRIDE
    _TEST_SCANNER_OVERRIDE = adapter
    try:
        yield
    finally:
        _TEST_SCANNER_OVERRIDE = prev


def get_malware_scanner() -> MalwareScannerAdapter:
    if _TEST_SCANNER_OVERRIDE is not None and getattr(settings, "DJANGO_ENV", "") == "test":
        return _TEST_SCANNER_OVERRIDE
    backend = getattr(settings, "FILE_SCANNER_BACKEND", "strict_quarantine").lower()
    host = getattr(settings, "CLAMAV_HOST", "")
    port = int(getattr(settings, "CLAMAV_PORT", 3310))
    if backend == "clamav" and host:
        return ClamAVDaemonScanner(host=host, port=port)
    return StrictQuarantineScanner()
