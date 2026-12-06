"""Service layer for reading and atomically updating the company policy Markdown file."""

import asyncio
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import re
import tempfile
from typing import Optional

from src.core.config import get_settings
from src.domain.errors import AppException
from src.domain.policies import PolicyDocumentResponse
from src.tools.policy_tool import reset_policy_cache

DEFAULT_POLICY_FILE_PATH = (Path(__file__).resolve().parent.parent / "tools" / "company_policies.md").resolve()


def _compute_etag(raw_bytes: bytes) -> str:
    """Compute a strong quoted SHA-256 ETag from exact UTF-8 file bytes."""
    return f'"{hashlib.sha256(raw_bytes).hexdigest()}"'


def _normalize_etag(etag: str) -> str:
    """Normalize optional W/ prefix and whitespace for ETag comparison."""
    cleaned = etag.strip()
    if cleaned.startswith("W/"):
        cleaned = cleaned[2:].strip()
    if not (cleaned.startswith('"') and cleaned.endswith('"')):
        cleaned = f'"{cleaned.strip(chr(34))}"'
    return cleaned


def _count_sections(content: str) -> int:
    """Count level-2 Markdown section headers (## ...)."""
    return len(re.findall(r"^##\s+", content, flags=re.MULTILINE))


class PolicyService:
    """Manages safe, atomic, concurrency-checked access to company_policies.md."""

    def __init__(self, policy_path: Optional[Path] = None) -> None:
        if policy_path is not None:
            resolved = policy_path.resolve()
            self._seed_from_default = False
        else:
            configured = (get_settings().POLICY_FILE_PATH or "").strip()
            if configured:
                resolved = Path(configured).expanduser().resolve()
                self._seed_from_default = resolved != DEFAULT_POLICY_FILE_PATH
            else:
                resolved = DEFAULT_POLICY_FILE_PATH
                self._seed_from_default = False
        self._policy_path = resolved
        self._lock = asyncio.Lock()

    def _ensure_seeded(self) -> None:
        """Seed configured persistent policy path from bundled default on first access."""
        if not self._seed_from_default or self._policy_path.exists():
            return
        if not DEFAULT_POLICY_FILE_PATH.exists():
            return
        seed_bytes = DEFAULT_POLICY_FILE_PATH.read_bytes()
        self._policy_path.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_path = tempfile.mkstemp(
            dir=str(self._policy_path.parent),
            prefix=".company_policies_seed_",
            suffix=".tmp",
        )
        try:
            with os.fdopen(fd, "wb") as tmp_file:
                tmp_file.write(seed_bytes)
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
            os.replace(temp_path, self._policy_path)
        except OSError:
            if os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
            raise

    @property
    def policy_path(self) -> Path:
        return self._policy_path

    def _build_response(self, content: str, raw_bytes: bytes) -> PolicyDocumentResponse:
        stat = self._policy_path.stat()
        updated_at = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc)
        line_count = len(content.splitlines()) if content else 0
        return PolicyDocumentResponse(
            content=content,
            etag=_compute_etag(raw_bytes),
            size_bytes=len(raw_bytes),
            line_count=line_count,
            section_count=_count_sections(content),
            updated_at=updated_at,
        )

    async def get_policy(self) -> PolicyDocumentResponse:
        """Read the current company_policies.md document with ETag metadata."""
        try:
            self._ensure_seeded()
        except OSError as exc:
            raise AppException(
                message=f"Failed to initialize company policy document: {exc}",
                status_code=500,
                code="POLICY_READ_ERROR",
            ) from exc

        if not self._policy_path.exists():
            raise AppException(
                message=f"Company policy document '{self._policy_path.name}' not found.",
                status_code=404,
                code="NOT_FOUND",
            )

        try:
            raw_bytes = self._policy_path.read_bytes()
            content = raw_bytes.decode("utf-8")
        except OSError as exc:
            raise AppException(
                message=f"Failed to read company policy document: {exc}",
                status_code=500,
                code="POLICY_READ_ERROR",
            ) from exc

        return self._build_response(content, raw_bytes)

    async def update_policy(
        self,
        content: str,
        expected_etag: Optional[str] = None,
    ) -> PolicyDocumentResponse:
        """Atomically update company_policies.md with optional ETag concurrency check."""
        async with self._lock:
            try:
                self._ensure_seeded()
            except OSError as exc:
                raise AppException(
                    message=f"Failed to initialize company policy document: {exc}",
                    status_code=500,
                    code="POLICY_WRITE_ERROR",
                ) from exc

            if not self._policy_path.exists():
                raise AppException(
                    message=f"Company policy document '{self._policy_path.name}' not found.",
                    status_code=404,
                    code="NOT_FOUND",
                )

            current_bytes = self._policy_path.read_bytes()
            current_etag = _compute_etag(current_bytes)

            if expected_etag is not None and expected_etag.strip():
                if expected_etag.strip() != "*" and _normalize_etag(expected_etag) != current_etag:
                    raise AppException(
                        message=(
                            "The policy document was modified by another administrator. "
                            "Reload the latest version before saving."
                        ),
                        status_code=412,
                        code="POLICY_VERSION_CONFLICT",
                    )

            normalized_content = content.replace("\r\n", "\n")
            new_bytes = normalized_content.encode("utf-8")

            fd, temp_path = tempfile.mkstemp(
                dir=str(self._policy_path.parent),
                prefix=".company_policies_",
                suffix=".tmp",
            )
            try:
                with os.fdopen(fd, "wb") as tmp_file:
                    tmp_file.write(new_bytes)
                    tmp_file.flush()
                    os.fsync(tmp_file.fileno())
                os.replace(temp_path, self._policy_path)
            except OSError as exc:
                if os.path.exists(temp_path):
                    try:
                        os.remove(temp_path)
                    except OSError:
                        pass
                raise AppException(
                    message=f"Failed to save company policy document: {exc}",
                    status_code=500,
                    code="POLICY_WRITE_ERROR",
                ) from exc

            # Invalidate in-memory policy cache so explain_company_policies immediately reflects updates
            reset_policy_cache()

            return self._build_response(normalized_content, new_bytes)


_default_policy_service: Optional[PolicyService] = None


def get_policy_service() -> PolicyService:
    """Return the singleton PolicyService instance for FastAPI dependency injection."""
    global _default_policy_service
    configured = (get_settings().POLICY_FILE_PATH or "").strip()
    expected_path = Path(configured).expanduser().resolve() if configured else DEFAULT_POLICY_FILE_PATH
    if _default_policy_service is None or _default_policy_service.policy_path != expected_path:
        _default_policy_service = PolicyService()
    return _default_policy_service
