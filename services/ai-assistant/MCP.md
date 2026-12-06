# SwiftDrop — Model Context Protocol (FastMCP) Integration Guide

> **Service:** `services/ai-assistant`  
> **Protocol:** Model Context Protocol (MCP) Standard — JSON-RPC 2.0 over Server-Sent Events (SSE)  
> **Server Name:** `swiftdrop`  
> **Endpoint:** `https://swiftdrop.work/mcp` (production) · `http://127.0.0.1:8002/mcp` (local)  

---

## 1. Quick Start: Connect via SSE (Recommended)

SwiftDrop MCP is a remote server using the SSE transport. Users don't install Python or clone the repository: they add the server URL to their AI client.

| Where | URL |
| :--- | :--- |
| Production | `https://swiftdrop.work/mcp` |
| Local (`python src/mcp/server.py --transport sse`, or `make up`) | `http://127.0.0.1:8002/mcp` |

The public tools (tracking, fee estimates, policies, postal codes) work without any key. To use `get_my_active_parcels`, the client sends the user's own key as an HTTP header (section 3). In the configs below, replace `sd_live_YOUR_KEY` with your merchant API key, or leave the header out.

```
   [Claude]   [Claude Code]   [Gemini CLI]   [Cursor]   [Antigravity]
       │            │               │            │            │
       └────────────┴───────┬───────┴────────────┴────────────┘
                            ▼ (JSON-RPC 2.0 over SSE, optional X-API-Key header)
                ┌───────────────────────────────┐
                │  https://swiftdrop.work/mcp   │
                └───────────────────────────────┘
```

---

## 2. Client Configurations

### 2.1 Claude (claude.ai and Claude Desktop): custom connector
Settings → **Connectors** → **Add custom connector** → name `SwiftDrop`, URL `https://swiftdrop.work/mcp`. Then turn it on for a chat from the composer's connector menu.

A custom connector can't send an `X-API-Key` header, so this gives the public tools only. For `get_my_active_parcels` in Claude Desktop, use the `mcp-remote` config in 2.2.

### 2.2 Claude Desktop with a key (`mcp-remote`)
File: `%APPDATA%\Claude\claude_desktop_config.json` (Windows) or `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS)

```json
{
  "mcpServers": {
    "swiftdrop": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "https://swiftdrop.work/mcp",
        "--transport", "sse-only",
        "--header", "X-API-Key:${SWIFTDROP_API_KEY}"
      ],
      "env": { "SWIFTDROP_API_KEY": "sd_live_YOUR_KEY" }
    }
  }
}
```
The `env` entry is only there to fill `${SWIFTDROP_API_KEY}` in the `--header` argument; mcp-remote sends that header to the server. On Windows use `"npx.cmd"` if `npx` is not found. Restart Claude Desktop afterwards.

### 2.3 Claude Code
```bash
claude mcp add --transport sse swiftdrop https://swiftdrop.work/mcp --header "X-API-Key: sd_live_YOUR_KEY"
```
Check it with `claude mcp list`, or `/mcp` inside a session.

### 2.4 Gemini CLI
File: `~/.gemini/settings.json` (all projects) or `.gemini/settings.json` (one project). `url` selects the SSE transport.

```json
{
  "mcpServers": {
    "swiftdrop": {
      "url": "https://swiftdrop.work/mcp",
      "headers": { "X-API-Key": "sd_live_YOUR_KEY" }
    }
  }
}
```
Run `/mcp` inside Gemini CLI to see the server and its 5 tools. The Gemini web and mobile apps don't let users add their own MCP servers; use Gemini CLI or Antigravity.

### 2.5 Google Antigravity
File: `~/.gemini/config/mcp_config.json`

```json
{
  "mcpServers": {
    "swiftdrop": {
      "command": "npx.cmd",
      "args": [
        "-y", "mcp-remote", "https://swiftdrop.work/mcp",
        "--transport", "sse-only",
        "--header", "X-API-Key:${SWIFTDROP_API_KEY}"
      ],
      "env": { "SWIFTDROP_API_KEY": "sd_live_YOUR_KEY" }
    }
  }
}
```
*(On macOS / Linux, use `"npx"` instead of `"npx.cmd"`).*

### 2.6 Cursor IDE
File: `<workspace>/.cursor/mcp.json` or Global Cursor Settings

```json
{
  "mcpServers": {
    "swiftdrop": {
      "url": "https://swiftdrop.work/mcp",
      "headers": { "X-API-Key": "sd_live_YOUR_KEY" }
    }
  }
}
```

### 2.7 Windsurf / VS Code Roo Code
Use the `mcp-remote` block from 2.2 in `mcp_settings.json`.

---

## 3. Authentication

- **Public tools:** `track_parcel`, `estimate_shipping_fee`, `lookup_postal_code` and `explain_company_policies` need no key.
- **`get_my_active_parcels`** needs the user's own credentials, sent by their client as an HTTP header:
  - `X-API-Key: sd_live_...` (merchant API key), or
  - `Authorization: Bearer <access token>` (customer or merchant).

  The server reads the header from each tool-call request (`POST /mcp/messages/`), so each user's key is used only for their own calls. The key never goes through the model or the chat transcript. Explicit `api_key` / `authorization_token` tool arguments still work and take precedence, but they put the key in the transcript.
- **Remote (SSE) mode never falls back to the server's own `SWIFTDROP_API_KEY` / `SWIFTDROP_AUTH_TOKEN`.** A caller without a key gets "Authentication required"; it never sees the shipments of the account the server is configured with. That env fallback exists only for the local STDIO server (section 8), where the user runs the server with their own key.
- `MCP_REQUIRE_AUTH=true` (or `--require-auth`) additionally refuses the `GET /mcp` handshake without a key. It is off in production, so the public tools stay open.

---

## 4. Available Tools

| Tool | Description | Access |
| :--- | :--- | :--- |
| **`track_parcel`** | Retrieve tracking status and delivery milestones for a parcel. | Public |
| **`estimate_shipping_fee`** | Calculate shipping rate quote and estimated transit time. | Public |
| **`get_my_active_parcels`** | List active shipments for the authenticated merchant or customer. | Authenticated |
| **`explain_company_policies`** | Query courier shipping policies, prohibited items, and claims rules. | Public |
| **`lookup_postal_code`** | Lookup Sri Lankan 5-digit postal code by city or area name. | Public |

### Tool Parameters

#### `track_parcel`
- `tracking_number` *(string, required)*: Parcel tracking code (format: `SD-YYYYMMDD-XXXXXX`, e.g. `SD-20261120-JR47QE` or `SD-20261117-EPV1M4`).

#### `estimate_shipping_fee`
- `weight_kg` *(float, required)*: Package gross weight in kilograms (`0.01` to `50.0`).
- `pickup_postal_code` *(string, required)*: 5-digit origin postal code.
- `delivery_postal_code` *(string, required)*: 5-digit destination postal code.
- `service_type` *(string, optional)*: Delivery tier (`"STANDARD"`, `"EXPRESS"`, or `"SAME_DAY"`).
- `length_cm` *(float, optional)*: Package length in cm.
- `width_cm` *(float, optional)*: Package width in cm.
- `height_cm` *(float, optional)*: Package height in cm.

#### `get_my_active_parcels`
- `status` *(string, optional)*: Filter by milestone (`"BOOKED"`, `"IN_TRANSIT"`, etc.).
- `limit` *(integer, optional)*: Max records to return (default: `10`, max: `50`).
- `authorization_token` *(string, optional)*: Bearer token (defaults to configured API key or gateway header).

#### `explain_company_policies`
- `query` *(string, required)*: Topic to query (e.g., `"prohibited items"`, `"packaging"`).

#### `lookup_postal_code`
- `city_or_area` *(string, required)*: City, town, or area name.

---

## 5. Context Resources

| Resource URI | Description | MIME Type |
| :--- | :--- | :--- |
| **`swiftdrop://policies`** | Official shipping guidelines and packaging policy. | `text/markdown` |
| **`swiftdrop://sla-matrix`** | Delivery service transit time SLAs. | `application/json` |

---

## 6. Connectivity Verification

Verify connection to the SSE server using `curl`:

```bash
curl -i -N http://127.0.0.1:8002/mcp
```

Expected response:
```http
HTTP/1.1 200 OK
content-type: text/event-stream
cache-control: no-cache
x-accel-buffering: no
```

The handshake only proves the stream opens. To prove a full session works (initialize, `tools/list`), run the gateway smoke test, which opens a real MCP session; production is `https://swiftdrop.work/mcp`:

```bash
python deploy/scripts/smoke-test.py https://swiftdrop.work   # see the "MCP ..." lines
```

---

## 7. Troubleshooting

- **`401 Unauthorized` on connection:** Ensure your configuration supplies a valid `X-API-Key` (e.g., `sd_live_...`).
- **`422 Unprocessable Entity` on fee estimation:** Ensure weight is $\ge 0.01\text{ kg}$, and if providing dimensions, supply all three (`length_cm`, `width_cm`, `height_cm`).
- **`404 Could not find session` on `POST /mcp/messages/`:** the session's POST reached a different process from the one holding its `GET /mcp` stream. SSE sessions live in memory, so the MCP server must run as exactly one process: on Kubernetes the `ai-assistant-mcp` Deployment is `replicas: 1` with no HPA (`deploy/kubernetes/ai-assistant/deployment-mcp.yaml`). Do not scale it.
- **`429 Too Many Requests` through the gateway:** `/mcp` has its own limit (`mcp-ratelimit`, 120/min per IP, burst 30). A session needs several POSTs in a burst; don't put `/mcp` back on `ai-ratelimit`.
- **`get_my_active_parcels` says "Authentication required" although a key is configured:** the key isn't reaching the server as a header. With `mcp-remote`, the key must be in `--header "X-API-Key:${SWIFTDROP_API_KEY}"`; an `env` entry alone stays in the local proxy. Claude's custom connectors can't send headers: use the config in 2.2. The remote server deliberately ignores its own `SWIFTDROP_API_KEY`.
- **Tools not appearing in AI client:** Verify the SSE service is running on port `8002` or check your client's MCP configuration logs.

---

## 8. Local Contributor Setup (STDIO)

For contributors developing the Python service locally who prefer direct process execution without an SSE network daemon:

```json
{
  "mcpServers": {
    "swiftdrop-local": {
      "command": "E:\\Projects\\SwiftDrop\\services\\ai-assistant\\.venv\\Scripts\\python.exe",
      "args": [
        "E:\\Projects\\SwiftDrop\\services\\ai-assistant\\src\\mcp\\server.py"
      ],
      "env": {
        "PYTHONPATH": "E:\\Projects\\SwiftDrop\\services\\ai-assistant",
        "CORE_API_URL": "http://localhost:8080",
        "TRACKING_API_URL": "http://localhost:8081",
        "MOCK_LLM_MODE": "true",
        "USE_MOCK_UPSTREAM": "true",
        "SWIFTDROP_API_KEY": "sd_live_demo_merchant_123"
      }
    }
  }
}
```
