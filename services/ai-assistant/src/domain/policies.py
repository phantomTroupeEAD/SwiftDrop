"""Domain models for administrative management of the company policy knowledge base."""

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, field_validator

MAX_POLICY_CONTENT_CHARS = 200_000


class PolicyDocumentResponse(BaseModel):
    """Authoritative company policy markdown document with optimistic concurrency metadata."""

    content: str = Field(description="Raw Markdown content of company_policies.md")
    etag: str = Field(description="Strong SHA-256 ETag for optimistic concurrency (If-Match)")
    size_bytes: int = Field(ge=0, description="UTF-8 byte size of the policy document")
    line_count: int = Field(ge=0, description="Total number of lines in the document")
    section_count: int = Field(ge=0, description="Count of level-2 Markdown sections (## ...)")
    updated_at: datetime = Field(description="UTC timestamp of the last file modification")


class PolicyUpdateRequest(BaseModel):
    """Payload submitted by an ADMIN to update company_policies.md."""

    content: str = Field(
        min_length=1,
        max_length=MAX_POLICY_CONTENT_CHARS,
        description="Updated Markdown content (1 to 200,000 characters)",
    )
    etag: Optional[str] = Field(
        default=None,
        description="Optional expected ETag for optimistic concurrency if If-Match header is not used",
    )

    @field_validator("content")
    @classmethod
    def validate_content(cls, v: str) -> str:
        """Strip null bytes and reject empty or whitespace-only policy documents."""
        cleaned = v.replace("\x00", "")
        if not cleaned.strip():
            raise ValueError("Policy content cannot be empty or whitespace only")
        if len(cleaned) > MAX_POLICY_CONTENT_CHARS:
            raise ValueError(f"Policy content exceeds maximum length of {MAX_POLICY_CONTENT_CHARS} characters")
        return cleaned
