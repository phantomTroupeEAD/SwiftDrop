"""Core API parcels client tool for retrieving authenticated shipments with IDOR defense."""

import json
from typing import Any, Dict, List, Optional
import httpx

from src.core.config import get_settings
from src.domain.errors import AuthException, UpstreamServiceException
from src.domain.tools import ActiveParcelsInput
from src.tools.registry import register_tool


def _extract_parcel_items(raw_parcels: Any) -> List[Dict[str, Any]]:
    """Extract parcel dicts from list, envelope, or nested paginated data.items responses."""
    if isinstance(raw_parcels, list):
        return [p for p in raw_parcels if isinstance(p, dict)]

    if not isinstance(raw_parcels, dict):
        return []

    container = raw_parcels["data"] if "data" in raw_parcels else raw_parcels
    if isinstance(container, list):
        return [p for p in container if isinstance(p, dict)]

    if isinstance(container, dict):
        for key in ("items", "parcels", "orders"):
            nested = container.get(key)
            if isinstance(nested, list):
                return [p for p in nested if isinstance(p, dict)]
        if "id" in container or "tracking_number" in container:
            return [container]

    return []


def sanitize_parcel_item(item: Dict[str, Any]) -> Dict[str, Any]:
    """Strip sensitive PII (recipient phone, recipient street address) from parcel record."""
    recipient = item.get("recipient")
    recipient_city = "Unknown"
    if isinstance(recipient, dict) and recipient.get("city"):
        recipient_city = str(recipient["city"])
    elif item.get("recipient_city"):
        recipient_city = str(item["recipient_city"])
    elif item.get("destination_city"):
        recipient_city = str(item["destination_city"])

    return {
        "id": item.get("id"),
        "tracking_number": item.get("tracking_number"),
        "status": item.get("status"),
        "recipient_city": recipient_city,
        "service_type": item.get("service_type"),
        "created_at": item.get("created_at"),
        "updated_at": item.get("updated_at"),
    }


@register_tool(
    name="list_active_parcels",
    description="Retrieve a list of active shipments belonging to the authenticated customer or merchant.",
    input_schema=ActiveParcelsInput,
    is_read_only=True,
    aliases=["get_my_active_parcels"],
)
async def parcels_tool(
    input_data: ActiveParcelsInput,
    context: Optional[Dict[str, Any]] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """Query Member 2 Core API parcels endpoint strictly forwarding authenticated user credentials."""
    context = context or {}
    settings = get_settings()

    # 1. Check for Merchant API Key (e.g. sd_live_...)
    # The server's own SWIFTDROP_API_KEY / SWIFTDROP_AUTH_TOKEN are a fallback for a single user
    # running the MCP server locally (STDIO). Callers serving many users (remote MCP, REST chat) set
    # disable_env_credentials so an anonymous caller never gets that account's shipments.
    allow_env = not context.get("disable_env_credentials")
    raw_api_key = (
        context.get("x-api-key")
        or context.get("X-API-Key")
        or context.get("api_key")
        or (settings.swiftdrop_api_key.get_secret_value() if allow_env else "")
    )
    api_key = raw_api_key.strip() if isinstance(raw_api_key, str) else ""

    # 2. Check for Customer JWT Bearer token
    raw_auth = (
        context.get("authorization")
        or context.get("Authorization")
        or context.get("customer_jwt")
        or context.get("authorization_token")
    )
    auth_header = raw_auth.strip() if isinstance(raw_auth, str) else ""

    if not auth_header and not api_key and allow_env:
        env_token = settings.swiftdrop_auth_token.get_secret_value().strip()
        if env_token:
            auth_header = env_token

    if not auth_header and not api_key:
        raise AuthException(
            "Authentication required: Authentication token required. Please sign in to your SwiftDrop account to view your active parcels."
        )

    role = str(context.get("role") or "").upper()
    if api_key or role == "MERCHANT":
        target_url = f"{settings.core_api_base_url.rstrip('/')}/api/v1/merchant/orders"
    else:
        target_url = f"{settings.core_api_base_url.rstrip('/')}/api/v1/parcels"

    headers: Dict[str, str] = {
        "Accept": "application/json",
    }
    if api_key:
        headers["X-API-Key"] = api_key
    elif auth_header:
        if not auth_header.lower().startswith("bearer "):
            headers["Authorization"] = f"Bearer {auth_header}"
        else:
            headers["Authorization"] = auth_header

    params: Dict[str, Any] = {"limit": input_data.limit}
    if input_data.status:
        status_val = input_data.status.value
        params["status"] = status_val
        params["status_filter"] = status_val

    timeouts = httpx.Timeout(connect=2.0, read=5.0, write=5.0, pool=5.0)
    close_client = False
    if client is None:
        client = httpx.AsyncClient(timeout=timeouts)
        close_client = True

    try:
        response = await client.get(target_url, headers=headers, params=params)

        if response.status_code in (401, 403):
            raise AuthException("Unauthorized or expired session credentials")

        if response.status_code >= 400:
            raise UpstreamServiceException(
                "Core API Parcels",
                f"Received HTTP {response.status_code} from parcels service: {response.text}",
            )

        try:
            raw_parcels = response.json()
        except (json.JSONDecodeError, ValueError) as json_err:
            raise UpstreamServiceException(
                "Core API Parcels",
                f"Malformed non-JSON response received: {json_err}",
            )

        items = _extract_parcel_items(raw_parcels)

        sanitized_items = [sanitize_parcel_item(p) for p in items]

        return {
            "count": len(sanitized_items),
            "parcels": sanitized_items,
            "grounded": True,
        }

    except (httpx.TimeoutException, httpx.RequestError) as exc:
        if close_client and settings.is_mock_mode:
            return {
                "count": 0,
                "parcels": [],
                "grounded": False,
            }
        if isinstance(exc, httpx.TimeoutException):
            raise UpstreamServiceException(
                "Core API Parcels",
                f"Parcels request timed out: {exc}",
            )
        raise UpstreamServiceException(
            "Core API Parcels",
            f"Network error communicating with parcels service: {exc}",
        )
    finally:
        if close_client:
            await client.aclose()
