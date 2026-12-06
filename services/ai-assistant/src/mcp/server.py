"""Official Model Context Protocol (FastMCP) server for SwiftDrop AI Delivery Assistant."""

import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, Mapping, Optional

# Ensure project root (services/ai-assistant) is in sys.path for direct execution
_PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(_PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(_PROJECT_ROOT))

try:
    # mcp >= 2.0 (FastMCP renamed to MCPServer in mcp.server.mcpserver)
    from mcp.server.mcpserver import Context, MCPServer as FastMCP
except (ImportError, ModuleNotFoundError):
    # mcp < 2.0 fallback
    from mcp.server.fastmcp import Context, FastMCP

from src.tools.registry import execute_tool

# Initialize FastMCP Server
mcp = FastMCP(
    name="SwiftDrop Logistics Assistant",
    instructions=(
        "Official Model Context Protocol server for the SwiftDrop Courier Management Platform in Sri Lanka. "
        "Allows external AI models, IDE assistants (Cursor), and desktop tools (Claude Desktop) to track "
        "shipment milestones, calculate delivery fees, retrieve active consignments, and query courier policies."
    ),
)


# -------------------------------------------------------------------------
# Per-request credentials (remote SSE mode)
# -------------------------------------------------------------------------
# A remote MCP client (Claude Code, Gemini CLI, Cursor, mcp-remote for Claude Desktop) sends the
# user's own credentials as HTTP headers on every request: "X-API-Key: sd_live_..." (merchant API
# key) or "Authorization: Bearer <jwt>". A tool call arrives as POST /mcp/messages/, and the SDK
# hands the tool that POST's headers through its Context. Reading them per request keeps each
# user's key to their own calls; nothing is stored between requests.

# True when serving remote clients over SSE. Then the server's own SWIFTDROP_API_KEY /
# SWIFTDROP_AUTH_TOKEN are never used as a fallback: an anonymous remote user must not see the
# shipments of whatever account the server was configured with. The env fallback stays for STDIO,
# where the user runs the server themselves with their own key.
_REMOTE_MODE = False

_API_KEY_PATTERN = re.compile(r"^sd_(live|test)_[a-zA-Z0-9_-]{8,}$")


def _credentials_from_headers(headers: Optional[Mapping[str, str]]) -> Dict[str, str]:
    """Extract the caller's X-API-Key / Bearer Authorization from request headers."""
    found: Dict[str, str] = {}
    if not headers:
        return found
    lowered = {str(k).lower(): str(v).strip() for k, v in headers.items()}
    if lowered.get("x-api-key"):
        found["x-api-key"] = lowered["x-api-key"]
    auth = lowered.get("authorization", "")
    if auth.lower().startswith("bearer ") and len(auth) > 7:
        found["authorization"] = auth
    return found


def _request_headers(ctx: Any) -> Optional[Mapping[str, str]]:
    """Headers of the HTTP request that carried this tool call (None over STDIO or without ctx)."""
    if ctx is None:
        return None
    try:
        headers = getattr(ctx, "headers", None)  # mcp >= 2.0
        if headers is None:
            request = getattr(ctx.request_context, "request", None)  # mcp 1.x
            headers = getattr(request, "headers", None)
        return headers
    except (AttributeError, LookupError, ValueError):
        return None


def build_sse_app(host: str, require_auth: bool = False) -> Any:
    """ASGI app for the remote SSE transport: GET /mcp stream, POST /mcp/messages/."""
    global _REMOTE_MODE
    _REMOTE_MODE = True
    app: Any = mcp.sse_app(sse_path="/mcp", message_path="/mcp/messages/", host=host)
    if require_auth:
        app = SSEHandshakeAuthMiddleware(app)
    return app


# -------------------------------------------------------------------------
# FastMCP Tools (Strictly Read-Only Operational Capabilities)
# -------------------------------------------------------------------------

@mcp.tool()
async def track_parcel(tracking_number: str) -> Dict[str, Any]:
    """Track real-time shipment status, sanitized milestones, and destination city for a SwiftDrop parcel.

    Args:
        tracking_number: Authoritative parcel tracking code in canonical format SD-YYYYMMDD-XXXXXX (e.g. SD-20261120-JR47QE).
    """
    record = await execute_tool("track_parcel_status", {"tracking_number": tracking_number})
    if record.status == "SUCCESS" and isinstance(record.result, dict):
        return record.result
    return {
        "found": False,
        "tracking_number": tracking_number,
        "error": record.error_message,
        "grounded": True,
    }


@mcp.tool()
async def estimate_shipping_fee(
    weight_kg: float,
    pickup_postal_code: str,
    delivery_postal_code: str,
    service_type: str = "STANDARD",
    length_cm: Optional[float] = None,
    width_cm: Optional[float] = None,
    height_cm: Optional[float] = None,
) -> Dict[str, Any]:
    """Calculate authoritative courier delivery fee quotes, estimated transit hours, and prefilled booking actions in Sri Lankan Rupees (LKR).

    Args:
        weight_kg: Gross package weight in kilograms (must be > 0.0 and <= 50.0).
        pickup_postal_code: 5-digit origin pickup postal code (e.g. 00100 for Colombo).
        delivery_postal_code: 5-digit destination delivery postal code (e.g. 20000 for Kandy).
        service_type: Delivery tier (STANDARD, EXPRESS, SAME_DAY).
        length_cm: Optional package length in centimeters (<= 300.0).
        width_cm: Optional package width in centimeters (<= 300.0).
        height_cm: Optional package height in centimeters (<= 300.0).
    """
    arguments: Dict[str, Any] = {
        "weight_kg": weight_kg,
        "pickup_postal_code": pickup_postal_code,
        "delivery_postal_code": delivery_postal_code,
        "service_type": service_type,
    }
    if length_cm is not None:
        arguments["length_cm"] = length_cm
    if width_cm is not None:
        arguments["width_cm"] = width_cm
    if height_cm is not None:
        arguments["height_cm"] = height_cm

    record = await execute_tool("estimate_delivery_fee", arguments)
    if record.status == "SUCCESS" and isinstance(record.result, dict):
        return record.result
    return {"error": record.error_message, "grounded": True}


@mcp.tool()
async def get_my_active_parcels(
    authorization_token: Optional[str] = None,
    api_key: Optional[str] = None,
    limit: int = 10,
    status: Optional[str] = None,
    ctx: Context = None,  # type: ignore[assignment]  # injected by the MCP SDK, not a tool argument
) -> Dict[str, Any]:
    """Retrieve currently active shipments belonging to the authenticated customer or merchant.

    Args:
        authorization_token: Optional customer/merchant JWT Bearer token. Leave empty: the user's client normally sends it as an Authorization header.
        api_key: Optional Merchant API Key (e.g. 'sd_live_...'). Leave empty: the user's client normally sends it as an X-API-Key header.
        limit: Maximum number of active parcels to return (1-50, default: 10).
        status: Optional lifecycle status filter (e.g. IN_TRANSIT, OUT_FOR_DELIVERY).
    """
    arguments: Dict[str, Any] = {"limit": limit}
    if status is not None:
        arguments["status"] = status

    # Precedence: explicit tool arguments, then the connection's headers, then (STDIO only) env.
    context: Dict[str, Any] = _credentials_from_headers(_request_headers(ctx))
    if authorization_token:
        context["authorization"] = authorization_token
        context.pop("x-api-key", None)
    if api_key:
        context["x-api-key"] = api_key
    if _REMOTE_MODE:
        context["disable_env_credentials"] = True

    record = await execute_tool("list_active_parcels", arguments, context=context)
    if record.status == "SUCCESS" and isinstance(record.result, dict):
        return record.result
    error = record.error_message or ""
    if error.startswith("Authentication required"):
        error += (
            " MCP clients: send the key as an 'X-API-Key: sd_live_...' or 'Authorization: Bearer <token>' "
            "header in your client's MCP config (see MCP.md section 2)."
        )
    return {"error": error, "count": 0, "parcels": []}


@mcp.tool()
async def explain_company_policies(query: str) -> Dict[str, Any]:
    """Explain courier packaging guidelines, prohibited commodities, transit SLAs, and damaged parcel dispute windows.

    Args:
        query: Specific inquiry topic (e.g. 'prohibited items', 'packaging rules', 'SLA', 'damaged parcel claim').
    """
    record = await execute_tool("explain_company_policies", {"query": query})
    if record.status == "SUCCESS" and isinstance(record.result, dict):
        return record.result
    return {"error": record.error_message}


@mcp.tool()
async def lookup_postal_code(city_or_area: str) -> Dict[str, Any]:
    """Lookup Sri Lankan 5-digit postal code, administrative district, and province for any town or suburb.

    Args:
        city_or_area: City, town, suburb, or postal zone (e.g. 'Walasmulla', 'Kadugannawa', 'Colombo 03', 'Kegalle').
    """
    record = await execute_tool("lookup_postal_code", {"query": city_or_area})
    if record.status == "SUCCESS" and isinstance(record.result, dict):
        return record.result
    return {"found": False, "error": record.error_message}


# -------------------------------------------------------------------------
# Authoritative MCP Resources (Context Injection for External LLMs)
# -------------------------------------------------------------------------

@mcp.resource("swiftdrop://policies")
def get_company_policies_resource() -> str:
    """Authoritative SwiftDrop shipping policies, prohibited goods, packaging standards, and dispute rules."""
    policy_file = Path(__file__).parent.parent / "tools" / "company_policies.md"
    if policy_file.exists():
        return policy_file.read_text(encoding="utf-8")
    return (
        "# SwiftDrop Policies\n"
        "Max weight: 50.0kg. Prohibited items: explosives, hazardous chemicals, narcotics, live animals."
    )


@mcp.resource("swiftdrop://sla-matrix")
def get_sla_matrix_resource() -> str:
    """Structured transit Service Level Agreements (SLAs) across Sri Lanka delivery zones."""
    matrix = {
        "express": {
            "name": "Express Delivery",
            "coverage_zones": "Colombo Metropolitan & Suburbs (10000–10500)",
            "sla_hours": 24,
            "description": "Same-day or guaranteed 24 hours dispatch.",
        },
        "standard": {
            "name": "Standard Delivery",
            "coverage_zones": "Western & Southern Provinces (11000–13500, 80000–82500)",
            "sla_hours": 72,
            "description": "48 to 72 hours linehaul delivery.",
        },
        "outstation": {
            "name": "Outstation Delivery",
            "coverage_zones": "Northern, Eastern, Central & Uva Provinces (20000–72500)",
            "sla_hours": 120,
            "description": "3 to 5 business days delivery via regional hubs.",
        },
    }
    return json.dumps(matrix, indent=2)


# -------------------------------------------------------------------------
# Server Execution Entrypoint (STDIO or SSE)
# -------------------------------------------------------------------------

class SSEHandshakeAuthMiddleware:
    """Validate X-API-Key or Bearer token on GET /mcp when authentication is enabled."""

    def __init__(self, app: Any):
        self.app = app

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] == "http" and scope["path"] == "/mcp" and scope["method"] == "GET":
            from starlette.responses import Response
            headers = dict(scope.get("headers", []))
            api_key = headers.get(b"x-api-key", b"").decode("utf-8")
            auth = headers.get(b"authorization", b"").decode("utf-8")
            valid = False
            if api_key and _API_KEY_PATTERN.match(api_key.strip()):
                valid = True
            elif auth and auth.startswith("Bearer "):
                valid = True

            if not valid:
                response = Response(
                    content=json.dumps({"error": "Unauthorized: valid X-API-Key or Bearer token required for /mcp"}),
                    status_code=401,
                    media_type="application/json",
                )
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


if __name__ == "__main__":
    import argparse
    from src.core.config import get_settings

    parser = argparse.ArgumentParser(description="SwiftDrop FastMCP Server")
    parser.add_argument(
        "--transport",
        choices=["stdio", "sse"],
        default="stdio",
        help="Transport protocol to use (stdio or sse)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=8002,
        help="Port for SSE transport (default: 8002)",
    )
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="Bind host for SSE transport (default: 127.0.0.1)",
    )
    parser.add_argument(
        "--require-auth",
        action="store_true",
        help="Require valid X-API-Key or Bearer token on SSE /mcp handshake",
    )
    args = parser.parse_args()

    if args.transport == "sse":
        print(
            f"Starting SwiftDrop FastMCP SSE Server at http://{args.host}:{args.port}/mcp",
            file=sys.stderr,
        )
        settings = get_settings()
        require_auth = args.require_auth or settings.MCP_REQUIRE_AUTH
        import anyio
        import uvicorn
        if require_auth:
            print("Enforcing X-API-Key / Bearer auth on /mcp handshake", file=sys.stderr)
        app = build_sse_app(host=args.host, require_auth=require_auth)
        config = uvicorn.Config(app, host=args.host, port=args.port, log_level=str(mcp.settings.log_level).lower())
        anyio.run(uvicorn.Server(config).serve)
    else:
        mcp.run(transport="stdio")
