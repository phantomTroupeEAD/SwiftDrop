"""Comprehensive API, RBAC, concurrency, and edge-case tests for Admin Company Policies endpoints."""

import asyncio
from pathlib import Path
from fastapi.testclient import TestClient
import pytest

from src.core.security import create_jwt_token
from src.domain.errors import AppException
from src.domain.policies import MAX_POLICY_CONTENT_CHARS
from src.domain.tools import CompanyPolicyInput
from src.main import app
from src.services.policy_service import PolicyService, get_policy_service
from src.tools.policy_tool import policy_tool, reset_policy_cache

SAMPLE_POLICY = """# SwiftDrop Courier Services — Policies

## 1. Packaging Standards
Maximum weight is 50.0 kg.

## 2. Prohibited Items
Explosives and narcotics are strictly prohibited.
"""


def _auth_headers(role: str = "ADMIN", expires_in: int = 900, secret: str | None = None, alg: str = "HS256") -> dict:
    token = create_jwt_token(
        user_id=f"usr_{role.lower()}_01",
        role=role,
        email=f"{role.lower()}@swiftdrop.local",
        expires_in_seconds=expires_in,
        secret_key=secret,
        algorithm=alg,
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def isolated_policy_file(tmp_path: Path):
    """Provide an isolated temporary company_policies.md and override FastAPI dependency."""
    policy_file = tmp_path / "company_policies.md"
    policy_file.write_bytes(SAMPLE_POLICY.encode("utf-8"))
    service = PolicyService(policy_path=policy_file)

    app.dependency_overrides[get_policy_service] = lambda: service
    reset_policy_cache()
    try:
        yield policy_file, service
    finally:
        app.dependency_overrides.pop(get_policy_service, None)
        reset_policy_cache()


# ---------------------------------------------------------------------------
# 1. Authentication (401 Unauthorized)
# ---------------------------------------------------------------------------

def test_policies_requires_authentication(isolated_policy_file):
    client = TestClient(app)

    res_get = client.get("/api/v1/ai/admin/policies")
    assert res_get.status_code == 401

    res_put = client.put("/api/v1/ai/admin/policies", json={"content": "# Updated"})
    assert res_put.status_code == 401


@pytest.mark.parametrize(
    "headers",
    [
        {"Authorization": "Basic dXNlcjpwYXNz"},
        {"Authorization": "Bearer not.a.validjwt"},
        _auth_headers(role="ADMIN", expires_in=-60),
        _auth_headers(role="ADMIN", secret="wrong-secret-key-totally-invalid-12345"),
        _auth_headers(role="ADMIN", alg="none"),
    ],
)
def test_policies_rejects_invalid_or_expired_tokens(isolated_policy_file, headers):
    client = TestClient(app)

    res_get = client.get("/api/v1/ai/admin/policies", headers=headers)
    assert res_get.status_code == 401

    res_put = client.put("/api/v1/ai/admin/policies", headers=headers, json={"content": "# Updated"})
    assert res_put.status_code == 401


# ---------------------------------------------------------------------------
# 2. RBAC Authorization (403 Forbidden for all non-ADMIN roles)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("role", ["CUSTOMER", "MERCHANT", "DISPATCHER", "COURIER"])
def test_policies_forbids_non_admin_roles(isolated_policy_file, role):
    client = TestClient(app)
    headers = _auth_headers(role=role)

    res_get = client.get("/api/v1/ai/admin/policies", headers=headers)
    assert res_get.status_code == 403
    assert res_get.json()["error"]["code"] == "FORBIDDEN"

    res_put = client.put("/api/v1/ai/admin/policies", headers=headers, json={"content": "# Hacked"})
    assert res_put.status_code == 403
    assert res_put.json()["error"]["code"] == "FORBIDDEN"

    # File must remain untouched
    policy_file, _ = isolated_policy_file
    assert policy_file.read_text(encoding="utf-8") == SAMPLE_POLICY


# ---------------------------------------------------------------------------
# 3. Happy Paths (GET & PUT as ADMIN)
# ---------------------------------------------------------------------------

def test_admin_can_read_company_policies(isolated_policy_file):
    client = TestClient(app)
    res = client.get("/api/v1/ai/admin/policies", headers=_auth_headers("ADMIN"))

    assert res.status_code == 200
    body = res.json()
    assert body["content"] == SAMPLE_POLICY
    assert body["etag"].startswith('"') and body["etag"].endswith('"')
    assert res.headers.get("etag") == body["etag"]
    assert res.headers.get("cache-control") == "no-store"
    assert body["size_bytes"] == len(SAMPLE_POLICY.encode("utf-8"))
    assert body["section_count"] == 2
    assert body["line_count"] == len(SAMPLE_POLICY.splitlines())
    assert "updated_at" in body


def test_admin_can_update_company_policies_with_if_match(isolated_policy_file):
    policy_file, _ = isolated_policy_file
    client = TestClient(app)
    headers = _auth_headers("ADMIN")

    get_res = client.get("/api/v1/ai/admin/policies", headers=headers)
    initial_etag = get_res.json()["etag"]

    updated_md = (
        "# SwiftDrop Courier Services — Updated Policies\r\n\r\n"
        "## 1. Packaging Standards\r\n"
        "Max weight is 40.0 kg. Currency: LKR → Rs.\r\n\r\n"
        "## 2. Prohibited Items\r\n"
        "Hazardous materials are prohibited.\r\n\r\n"
        "## 3. Express SLA\r\n"
        "Same-day delivery within 6 hours.\r\n"
    )
    put_res = client.put(
        "/api/v1/ai/admin/policies",
        headers={**headers, "If-Match": initial_etag},
        json={"content": updated_md},
    )

    assert put_res.status_code == 200
    body = put_res.json()
    assert body["etag"] != initial_etag
    assert put_res.headers.get("etag") == body["etag"]
    assert body["section_count"] == 3
    # CRLF normalized to LF
    assert "\r\n" not in body["content"]
    assert "LKR → Rs." in body["content"]
    assert policy_file.read_text(encoding="utf-8") == body["content"]

    # Ensure atomic write cleaned up all temp files
    tmp_files = list(policy_file.parent.glob(".company_policies_*.tmp"))
    assert tmp_files == []


def test_admin_can_update_using_body_etag(isolated_policy_file):
    client = TestClient(app)
    headers = _auth_headers("ADMIN")
    initial_etag = client.get("/api/v1/ai/admin/policies", headers=headers).json()["etag"]

    res = client.put(
        "/api/v1/ai/admin/policies",
        headers=headers,
        json={"content": "# New Policy\n\n## 1. Rules\nUpdated via body etag.", "etag": initial_etag},
    )
    assert res.status_code == 200
    assert "Updated via body etag." in res.json()["content"]


# ---------------------------------------------------------------------------
# 4. Optimistic Concurrency Control (412 Precondition Failed & Race Condition)
# ---------------------------------------------------------------------------

def test_put_rejects_stale_if_match_header(isolated_policy_file):
    policy_file, _ = isolated_policy_file
    client = TestClient(app)
    headers = _auth_headers("ADMIN")

    res = client.put(
        "/api/v1/ai/admin/policies",
        headers={**headers, "If-Match": '"stale-etag-value"'},
        json={"content": "# Should Not Overwrite"},
    )
    assert res.status_code == 412
    assert res.json()["error"]["code"] == "POLICY_VERSION_CONFLICT"
    assert policy_file.read_text(encoding="utf-8") == SAMPLE_POLICY


def test_put_rejects_stale_body_etag(isolated_policy_file):
    policy_file, _ = isolated_policy_file
    client = TestClient(app)
    headers = _auth_headers("ADMIN")

    res = client.put(
        "/api/v1/ai/admin/policies",
        headers=headers,
        json={"content": "# Should Not Overwrite", "etag": '"wrong-etag"'},
    )
    assert res.status_code == 412
    assert res.json()["error"]["code"] == "POLICY_VERSION_CONFLICT"
    assert policy_file.read_text(encoding="utf-8") == SAMPLE_POLICY


@pytest.mark.asyncio
async def test_concurrent_updates_with_same_etag_prevent_lost_update(isolated_policy_file):
    _, service = isolated_policy_file
    initial = await service.get_policy()

    results = await asyncio.gather(
        service.update_policy("# Admin A Update\n\n## 1. A\nFrom A", expected_etag=initial.etag),
        service.update_policy("# Admin B Update\n\n## 1. B\nFrom B", expected_etag=initial.etag),
        return_exceptions=True,
    )

    successes = [r for r in results if not isinstance(r, Exception)]
    conflicts = [r for r in results if isinstance(r, AppException) and r.status_code == 412]

    assert len(successes) == 1
    assert len(conflicts) == 1


# ---------------------------------------------------------------------------
# 5. Input Validation & Edge Cases (422, null bytes, missing file 404, cache invalidation)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"content": ""},
        {"content": "   \n\t  \r\n "},
        {"content": "A" * (MAX_POLICY_CONTENT_CHARS + 1)},
    ],
)
def test_put_validates_policy_payload(isolated_policy_file, payload):
    policy_file, _ = isolated_policy_file
    client = TestClient(app)

    res = client.put("/api/v1/ai/admin/policies", headers=_auth_headers("ADMIN"), json=payload)
    assert res.status_code == 422
    assert policy_file.read_text(encoding="utf-8") == SAMPLE_POLICY


def test_put_strips_null_bytes(isolated_policy_file):
    client = TestClient(app)
    headers = _auth_headers("ADMIN")
    initial_etag = client.get("/api/v1/ai/admin/policies", headers=headers).json()["etag"]

    res = client.put(
        "/api/v1/ai/admin/policies",
        headers={**headers, "If-Match": initial_etag},
        json={"content": "# Clean\x00 Policy\n\n## 1. Safe\nNo nulls\x00 here."},
    )
    assert res.status_code == 200
    assert "\x00" not in res.json()["content"]


def test_missing_policy_file_returns_404(tmp_path: Path):
    missing_file = tmp_path / "does_not_exist.md"
    service = PolicyService(policy_path=missing_file)
    app.dependency_overrides[get_policy_service] = lambda: service
    try:
        client = TestClient(app)
        headers = _auth_headers("ADMIN")
        assert client.get("/api/v1/ai/admin/policies", headers=headers).status_code == 404
        assert (
            client.put("/api/v1/ai/admin/policies", headers=headers, json={"content": "# New"}).status_code
            == 404
        )
    finally:
        app.dependency_overrides.pop(get_policy_service, None)


@pytest.mark.asyncio
async def test_policy_update_invalidates_policy_tool_cache(isolated_policy_file, monkeypatch):
    """Verify updating the policy invalidates _POLICY_CACHE so policy_tool reads fresh rules."""
    import importlib

    policy_file, service = isolated_policy_file
    policy_tool_module = importlib.import_module("src.tools.policy_tool")

    # Point static policy loader to our isolated temp file
    monkeypatch.setattr(
        policy_tool_module,
        "_load_static_policy_markdown",
        lambda: policy_file.read_text(encoding="utf-8"),
    )
    # Seed stale dynamic cache
    policy_tool_module._POLICY_CACHE["data"] = "## 1. Packaging Standards\nStale cached rule."
    policy_tool_module._POLICY_CACHE["timestamp"] = 9_999_999_999.0

    # Updating policy resets the cache
    await service.update_policy(
        "# SwiftDrop Policies\n\n## 1. Packaging Standards\nUpdated live limit: 45.0 kg.\n"
    )
    assert policy_tool_module._POLICY_CACHE["data"] is None

    # Force static fallback (no live Core API call)
    settings = policy_tool_module.get_settings()
    monkeypatch.setattr(settings, "AI_SERVICE_ROLE_TOKEN", type(settings.AI_SERVICE_ROLE_TOKEN)(""))

    result = await policy_tool(CompanyPolicyInput(query="packaging weight limit"))
    assert "45.0 kg" in result["policy_content"]


@pytest.mark.asyncio
async def test_policy_file_path_seeds_from_default_and_updates_policy_tool(tmp_path: Path, monkeypatch):
    """Verify POLICY_FILE_PATH auto-seeds from bundled default and is read by policy_tool."""
    import importlib

    policy_tool_module = importlib.import_module("src.tools.policy_tool")
    custom_path = tmp_path / "volume" / "company_policies.md"
    assert not custom_path.exists()

    settings = policy_tool_module.get_settings()
    monkeypatch.setattr(settings, "POLICY_FILE_PATH", str(custom_path))
    monkeypatch.setattr(settings, "AI_SERVICE_ROLE_TOKEN", type(settings.AI_SERVICE_ROLE_TOKEN)(""))
    reset_policy_cache()

    service = get_policy_service()
    assert service.policy_path == custom_path.resolve()

    initial = await service.get_policy()
    assert custom_path.exists()
    assert "SwiftDrop Courier Services" in initial.content

    updated_md = "# SwiftDrop Policies\n\n## 1. Packaging Standards\nPersistent volume max weight: 42.0 kg.\n"
    await service.update_policy(updated_md, expected_etag=initial.etag)

    result = await policy_tool(CompanyPolicyInput(query="persistent volume max weight"))
    assert "42.0 kg" in result["policy_content"]
