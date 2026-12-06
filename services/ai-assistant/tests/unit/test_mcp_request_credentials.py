"""Per-connection credentials for the remote (SSE) MCP server.

A remote MCP user's client sends their own key as a header (X-API-Key / Authorization) on every
request, including the POST that carries a tool call. get_my_active_parcels must use that key, keep
it apart from other sessions, and never fall back to the server's own SWIFTDROP_API_KEY /
SWIFTDROP_AUTH_TOKEN in remote mode.
"""

import asyncio
import socket
import threading
import time
from typing import Any, Dict, List

import pytest
from pydantic import SecretStr

import src.mcp.server as server
from src.core.config import get_settings
from src.domain.errors import AuthException
from src.tools.parcels_tool import parcels_tool
from src.domain.tools import ActiveParcelsInput


def test_credentials_from_headers_reads_api_key_and_bearer():
    headers = {
        "X-API-Key": "  sd_live_merchant_abc123  ",
        "Authorization": "Bearer eyJhbGciOi.payload.sig",
        "User-Agent": "mcp-remote",
    }
    assert server._credentials_from_headers(headers) == {
        "x-api-key": "sd_live_merchant_abc123",
        "authorization": "Bearer eyJhbGciOi.payload.sig",
    }


def test_credentials_from_headers_ignores_empty_and_non_bearer():
    assert server._credentials_from_headers({"x-api-key": "   ", "authorization": "Basic dXNlcjpwYXNz"}) == {}
    assert server._credentials_from_headers({"authorization": "Bearer "}) == {}
    assert server._credentials_from_headers(None) == {}


def test_ctx_parameter_is_not_exposed_as_a_tool_argument():
    """The SDK injects ctx; the model must not see it in the tool schema."""
    tools = asyncio.run(server.mcp.list_tools())
    schema = next(t for t in tools if t.name == "get_my_active_parcels")
    props = (getattr(schema, "input_schema", None) or getattr(schema, "inputSchema", None) or {}).get("properties", {})
    assert "ctx" not in props
    assert {"api_key", "authorization_token", "limit", "status"} <= set(props)


class _FakeCtx:
    def __init__(self, headers):
        self.headers = headers


@pytest.mark.asyncio
async def test_header_key_reaches_tool_and_disables_env_fallback(monkeypatch):
    captured: List[Dict[str, Any]] = []

    async def fake_execute_tool(name, arguments, context=None):
        captured.append(dict(context or {}))

        class Record:
            status = "SUCCESS"
            result = {"count": 0, "parcels": []}
            error_message = None

        return Record()

    monkeypatch.setattr(server, "execute_tool", fake_execute_tool)
    monkeypatch.setattr(server, "_REMOTE_MODE", True)

    ctx = _FakeCtx({"x-api-key": "sd_live_header_key_123"})
    await server.get_my_active_parcels(ctx=ctx)
    # An explicit tool argument wins over the request's header.
    await server.get_my_active_parcels(authorization_token="Bearer explicit", ctx=ctx)

    assert captured[0]["x-api-key"] == "sd_live_header_key_123"
    assert captured[0]["disable_env_credentials"] is True
    assert captured[1]["authorization"] == "Bearer explicit"
    assert "x-api-key" not in captured[1]


@pytest.mark.asyncio
async def test_remote_caller_without_key_never_gets_server_key(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "SWIFTDROP_API_KEY", SecretStr("sd_live_server_owned_key_999"))
    monkeypatch.setattr(settings, "SWIFTDROP_AUTH_TOKEN", SecretStr("server-owned-jwt"))

    with pytest.raises(AuthException):
        await parcels_tool(ActiveParcelsInput(limit=5), context={"disable_env_credentials": True})


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_sse_sessions_each_use_their_own_header_key(monkeypatch):
    """Real SSE server, two concurrent sessions with different keys: each tool call sees its own."""
    uvicorn = pytest.importorskip("uvicorn")
    sse_mod = pytest.importorskip("mcp.client.sse")
    from mcp import ClientSession

    seen: List[str] = []

    async def fake_execute_tool(name, arguments, context=None):
        seen.append((context or {}).get("x-api-key", "<none>"))

        class Record:
            status = "SUCCESS"
            result = {"count": 0, "parcels": [], "key": (context or {}).get("x-api-key")}
            error_message = None

        return Record()

    monkeypatch.setattr(server, "execute_tool", fake_execute_tool)
    monkeypatch.setattr(server, "_REMOTE_MODE", False)

    port = _free_port()
    app = server.build_sse_app(host="127.0.0.1")
    uv = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=uv.run, daemon=True)
    thread.start()
    try:
        deadline = time.time() + 10
        while not uv.started and time.time() < deadline:
            time.sleep(0.05)
        assert uv.started, "SSE server did not start"

        async def session(key: str) -> str:
            url = f"http://127.0.0.1:{port}/mcp"
            async with sse_mod.sse_client(url, headers={"X-API-Key": key}) as (r, w):
                async with ClientSession(r, w) as s:
                    await s.initialize()
                    res = await s.call_tool("get_my_active_parcels", {})
                    return res.content[0].text

        async def both():
            return await asyncio.gather(session("sd_live_alice_key_111"), session("sd_live_bob_key_222"))

        alice, bob = asyncio.run(both())
        assert "sd_live_alice_key_111" in alice and "sd_live_bob_key_222" not in alice
        assert "sd_live_bob_key_222" in bob and "sd_live_alice_key_111" not in bob
        assert sorted(seen) == ["sd_live_alice_key_111", "sd_live_bob_key_222"]
        assert server._REMOTE_MODE is True
    finally:
        uv.should_exit = True
        thread.join(timeout=10)


def test_rest_chat_context_never_allows_server_credentials():
    """The REST chat also serves many users: anonymous callers must not get the server's key."""
    from src.services.chat_service import ChatService

    context = ChatService()._build_execution_context(user=None, auth_token=None)
    assert context == {"disable_env_credentials": True}
