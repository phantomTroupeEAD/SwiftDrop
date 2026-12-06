"""Admin-only endpoints for reading and updating the AI Assistant's company_policies.md."""

import logging
from typing import Optional
from fastapi import APIRouter, Depends, Header, Request, Response, status

from src.api.middleware.rate_limit import get_dynamic_rate_limit, limiter
from src.core.security import AuthenticatedUser
from src.domain.errors import AppException, AuthException
from src.domain.policies import PolicyDocumentResponse, PolicyUpdateRequest
from src.services.policy_service import PolicyService, get_policy_service

logger = logging.getLogger("swiftdrop.ai_assistant.admin_policies")

router = APIRouter()


def require_admin(request: Request) -> AuthenticatedUser:
    """Enforce valid JWT authentication and strict ADMIN role authorization."""
    user: Optional[AuthenticatedUser] = getattr(request.state, "user", None)
    if user is None:
        raise AuthException("Authentication required. Please sign in as an administrator.")
    if str(user.role).upper() != "ADMIN":
        raise AppException(
            message="Administrator privileges are required to view or edit company policies.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN",
        )
    return user


@router.get(
    "/admin/policies",
    summary="Read Company Policy Document (Admin Only)",
    description="Returns the authoritative company_policies.md Markdown content and its SHA-256 ETag.",
    response_model=PolicyDocumentResponse,
    status_code=status.HTTP_200_OK,
)
@limiter.limit(get_dynamic_rate_limit)
async def get_company_policies(
    request: Request,
    response: Response,
    admin: AuthenticatedUser = Depends(require_admin),
    policy_service: PolicyService = Depends(get_policy_service),
) -> PolicyDocumentResponse:
    """Retrieve the current company policy Markdown document."""
    doc = await policy_service.get_policy()
    response.headers["ETag"] = doc.etag
    response.headers["Cache-Control"] = "no-store"
    logger.info("Admin %s (%s) loaded company policies (%d bytes)", admin.user_id, admin.role, doc.size_bytes)
    return doc


@router.put(
    "/admin/policies",
    summary="Update Company Policy Document (Admin Only)",
    description=(
        "Atomically updates company_policies.md. Supports optimistic concurrency via the If-Match header "
        "(or body etag) and immediately refreshes the AI Assistant policy knowledge base."
    ),
    response_model=PolicyDocumentResponse,
    status_code=status.HTTP_200_OK,
)
@limiter.limit(get_dynamic_rate_limit)
async def update_company_policies(
    request: Request,
    body: PolicyUpdateRequest,
    response: Response,
    if_match: Optional[str] = Header(default=None, alias="If-Match"),
    admin: AuthenticatedUser = Depends(require_admin),
    policy_service: PolicyService = Depends(get_policy_service),
) -> PolicyDocumentResponse:
    """Atomically replace company_policies.md with validated Markdown content."""
    expected_etag = if_match if if_match is not None else body.etag
    doc = await policy_service.update_policy(
        content=body.content,
        expected_etag=expected_etag,
    )
    response.headers["ETag"] = doc.etag
    response.headers["Cache-Control"] = "no-store"
    logger.info(
        "Admin %s (%s) updated company policies (%d bytes, etag=%s)",
        admin.user_id,
        admin.role,
        doc.size_bytes,
        doc.etag,
    )
    return doc
