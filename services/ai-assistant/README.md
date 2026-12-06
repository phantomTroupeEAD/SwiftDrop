# SwiftDrop — AI Delivery Assistant & FastMCP Service

[![Python 3.11](https://img.shields.io/badge/python-3.11-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.111+-009688.svg)](https://fastapi.tiangolo.com/)
[![MCP](https://img.shields.io/badge/FastMCP-Standard-orange.svg)](https://modelcontextprotocol.io/)
[![Docker](https://img.shields.io/badge/docker-ready-blue.svg)](https://www.docker.com/)

The **SwiftDrop AI Delivery Assistant** (`services/ai-assistant`) is an independently deployable microservice providing natural language parcel tracking, instant shipping fee quotations, active delivery overviews, and 1-click booking navigation for the SwiftDrop courier platform. 

It also functions as an official **Model Context Protocol (FastMCP) Server**, enabling developer tools (Antigravity, Claude Desktop, Cursor, autonomous agents) to interact with SwiftDrop logistics tools over standardized interfaces.

---

## 📑 Service Documentation Hub

| Document | Description |
| :--- | :--- |
| 📖 **[`LIVING_DOCUMENT.md`](./LIVING_DOCUMENT.md)** | **Exhaustive System Living Document:** Complete A-Z technical specifications, architectural decisions, invariant justifications, file-by-file breakdowns, and audit history. |
| 🌐 **[`API.md`](./API.md)** | **Co-Located API Contract:** Full HTTP REST endpoint contracts, JSON schemas, headers, and error response models. |
| 🔌 **[`MCP.md`](./MCP.md)** | **Dedicated FastMCP Integration Guide:** Complete Model Context Protocol guide, client setup recipes (Antigravity, Claude Desktop, Cursor), tools, resources, auth hierarchy, and troubleshooting. |
| 🗺️ **[`ROADMAP.md`](./ROADMAP.md)** | **Implementation Roadmap:** Complete 8-phase development roadmap and acceptance checklist. |

---

## 🌟 Key Capabilities

- **Natural Language Tracking:** Public tracking queries returning sanitized milestone timelines without disclosing personal customer information (`SEC-009`), supporting canonical Crockford Base32 tracking numbers (`SD-YYYYMMDD-XXXXXX`).
- **Instant Shipping Fee Estimation:** Instantaneous price estimations calculated via Core API's pricing engine.
- **Comprehensive Operating Standards & Policies Knowledge Base:** Authoritative 12-section courier policy manual (`company_policies.md`) and FastMCP resource (`swiftdrop://policies`) covering packaging limits, prohibited commodities, LKR tariffs & COD caps, transit SLAs, the 9-state lifecycle machine, ADR-004 delivery failure reason codes, proof-of-delivery rules, merchant onboarding & webhooks, and claims resolution.
- **Sri Lanka Postal Directory & Town Resolution:** Built-in directory of all 25 districts and sub-district towns (e.g. Hunnasgiriya `20948`, Kahatagasdigiliya `50130`, Walasmulla `82450`, Kadugannawa `20430`, Mawanella `71500`, Mirissa `81740`, Nivitigala `70450`), enabling instant postal code lookups and automated quote routing with length-bounded fuzzy substring matching.
- **Robust XML & Structured Tool Interception:** Seamlessly intercepts XML function-calling formats (`<function=...><parameter=...>` and `<tool_call>`) emitted by open-weights models (such as Nemotron and Qwen), suppressing raw markup from streaming tokens, executing authoritative tools against Core/Tracking APIs, and synthesizing clean, grounded conversational replies.
- **Core API & Tracking Contract Alignment:** Conforms strictly to Core API's `CreateQuoteRequest` schema (`origin_zone_id`, `destination_zone_id`, `actual_weight_kg`, `dimensions`, `service_level`), performs dynamic zone resolution via `GET /api/v1/zones?postal_code=...`, and unwraps standard `{"data": ...}` response envelopes.
- **Generative UI Action Cards:** Generates pre-filled `NAVIGATE_BOOKING` (role-aware: `/portal/book` or `/portal/merchants/orders`) and `NAVIGATE_TRACKING` / `VIEW_TRACKING` cards directly in the React web portal for seamless 1-click continuation.
- **FastMCP Protocol Server:** Exposes tools via STDIO and Server-Sent Events (SSE) for external AI agent integration (**+5 Assignment Bonus Marks**).
- **Dual LLM Engine:** Universal `AsyncOpenAI` client (OpenRouter, Groq, NVIDIA NIM, OpenAI, Ollama) paired with an offline deterministic mock adapter for zero-cost automated CI testing.
- **Role-Aware Tiered Rate Limiting:** Configurable SlowAPI engine enforcing 20 RPM for anonymous visitors, 60 RPM for authenticated customers, and 100 RPM for merchants/staff with RFC-7807 429 envelopes.
- **Cryptographic JWT Tenant Verification:** Zero-dependency HMAC-SHA256 token verification matching Core API standards (ADR-003, SEC-004/005) with IDOR defense.
- **Strict Invariants:** 100% read-only operations with **zero direct database access**; all persistence is mediated through authoritative Core APIs.
- **Real-Time Token & Tool Streaming (SSE):** Supports W3C-compliant Server-Sent Events (`POST /api/v1/ai/chat/stream`) yielding token-by-token deltas, tool lifecycle events (`tool_start`, `tool_end`), and generative UI action cards in real time with proxy buffering prevention (`X-Accel-Buffering: no`).
- **Enterprise Layered Clean Architecture:** Clean separation of concerns with Transport Layer (`src/api`), Application Service Layer (`src/services/chat_service.py`), Pure Domain Models (`src/domain`), Cross-Cutting Drivers (`src/core/security.py`, `src/core/logging.py`), and Modular Test Suites (`tests/{unit,api,security,e2e}/`).

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    subgraph Clients["Clients & Gateways"]
        Portal["React Web Portal"]
        Cursor["Antigravity / Claude / Cursor (MCP)"]
    end

    subgraph TransportLayer["Transport Layer (src/api & src/mcp)"]
        ChatRouter["ChatRouter (POST /chat & /chat/stream SSE)"]
        MCPRouter["FastMCP Server (STDIO & SSE :8002)"]
        HealthRouter["HealthRouter (/health/live, /health/ready)"]
        Middlewares["Auth, RateLimit, SecurityHeaders, CorrelationId"]
    end

    subgraph ServiceLayer["Application Service Layer (src/services)"]
        ChatService["ChatService (Session, Context, LLM, Guardrails)"]
    end

    subgraph DomainCore["Domain & Core Drivers (src/domain, src/core)"]
        DomainModels["Domain Chat & Tool DTOs"]
        SessionCache["In-Memory LRU Session Cache"]
        Security["HMAC-SHA256 JWT Security"]
        Logging["Structured Logger & Correlation IDs"]
    end

    subgraph UpstreamIntegrations["Upstream APIs & Services"]
        TrackingAPI["Tracking API (:8081)"]
        CorePricing["Core API Pricing (:8080)"]
        CoreParcels["Core API Parcels (:8080)"]
    end

    Portal --> Middlewares
    Cursor --> MCPRouter
    MCPRouter --> ChatService
    Middlewares --> ChatRouter
    Middlewares --> HealthRouter
    ChatRouter --> ChatService
    ChatService --> DomainModels
    ChatService --> SessionCache
    ChatService --> TrackingAPI
    ChatService --> CorePricing
    ChatService --> CoreParcels
```

---

## 🚀 Quick Start Guide

### 1. Local Setup
```bash
# Navigate to service directory
cd services/ai-assistant

# Create and activate virtual environment
python -m venv .venv
source .venv/bin/activate       # Linux / macOS
.\.venv\Scripts\Activate.ps1    # Windows PowerShell

# Install dependencies
pip install --upgrade pip
pip install -r requirements.txt

# Configure environment
cp .env.example .env
```

### 2. Run the HTTP REST Server (Port 8000)
```bash
uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload
```
- **Interactive Swagger Docs:** `http://localhost:8000/docs`
- **Liveness Probe:** `http://localhost:8000/health/live`

### 3. Run the Unified Mock Upstream Server (Port 8085)
To test live tool execution in isolation without running the Core API (8080) or Tracking API (8081):
```bash
# Terminal 1: Run the mock upstream server on dedicated port 8085
python -m scripts.mock_upstream_server

# Terminal 2: Run AI assistant with USE_MOCK_UPSTREAM=true in .env
python -m uvicorn src.main:app --port 8000 --reload
```
- **Mock Server Swagger Docs:** `http://localhost:8085/docs`

### 4. Run the FastMCP Server (For Antigravity / Cursor / Claude Desktop)

#### Option A: Local STDIO Subprocess (Desktop / Local Dev)
```bash
python src/mcp/server.py
```
Configure `~/.gemini/config/mcp_config.json`:
```json
{
  "mcpServers": {
    "swiftdrop-local": {
      "command": "<path-to-repo>/services/ai-assistant/.venv/bin/python",
      "args": [
        "<path-to-repo>/services/ai-assistant/src/mcp/server.py"
      ],
      "env": {
        "PYTHONPATH": "<path-to-repo>/services/ai-assistant",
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

#### Option B: Remote / Cloud SSE Server (`http://127.0.0.1:8002/mcp`)

> **Remote clients (Claude, Claude Code, Gemini CLI, Cursor):** connect to `https://swiftdrop.work/mcp` and send the user's key as an `X-API-Key` header. An `env` entry in an `mcp-remote` config only reaches the local proxy, not the server, and remote mode never uses the server's own `SWIFTDROP_API_KEY`. Per-client configs: [`MCP.md`](./MCP.md) section 2.

```bash
python src/mcp/server.py --transport sse --port 8002 --require-auth
```
Configure `~/.gemini/config/mcp_config.json`:
```json
{
  "mcpServers": {
    "swiftdrop": {
      "url": "http://127.0.0.1:8002/mcp",
      "headers": {
        "X-API-Key": "sd_live_demo_merchant_123"
      }
    }
  }
}
```

### 5. Run Automated Tests
```bash
python -m pytest -v
```

---

## 🐳 Production Containerization & Deployment

```bash
# Build multi-stage production Docker image (< 150MB)
docker build -t swiftdrop/ai-assistant:latest .

# Run container
# Run in dual mode (REST API on :8000, FastMCP SSE on :8002)
docker run -d -p 8000:8000 -p 8002:8002 --env-file .env --name swiftdrop-ai swiftdrop/ai-assistant:latest

# Or run specific modes via the container supervisor:
# docker run -d -p 8000:8000 swiftdrop/ai-assistant:latest api   # REST only
# docker run -d -p 8002:8002 swiftdrop/ai-assistant:latest mcp   # FastMCP SSE only
```

### Kubernetes Manifests (`deploy/kubernetes/ai-assistant/`)
- `deployment.yaml` — REST API only (`entrypoint.sh api`, :8000): 2 replicas, `RollingUpdate`, `readOnlyRootFilesystem: true`, non-root `appuser` (UID 10001), 20s termination grace, mounts `JWT_SECRET` from `core-api-secrets`.
- `service.yaml` — `ClusterIP` exposing `http-api` (8000).
- `deployment-mcp.yaml` — FastMCP SSE server (`entrypoint.sh mcp`, :8002) as its own Deployment `ai-assistant-mcp` plus Service, **always 1 replica, `Recreate`, no HPA**. SSE sessions live in the memory of the process that opened them: with more than one pod, `POST /mcp/messages/` lands on pods that never saw the session and returns 404 `Could not find session`. TCP probes on 8002 (the server has no HTTP health route). The gateway routes `/mcp` here with its own `mcp-ratelimit` (120/min, burst 30), because one MCP session sends a burst of POSTs that `ai-ratelimit` (10/min, burst 2) would reject with 429. `deploy/scripts/smoke-test.py` opens a real MCP session after every deploy.
- `configmap.yaml` & `secret.yaml.example` — Cluster environment configuration (`LOG_LEVEL: "info"`).
- `hpa.yaml` — Horizontal Pod Autoscaler (1 to 3 replicas) for the REST Deployment only. Never add one for `ai-assistant-mcp`.

### Container Build Hygiene (`.dockerignore`)
- `.dockerignore` blocks `.env*`, `.venv/`, `__pycache__/`, test caches, and coverage artifacts from being baked into production container layers, preventing API key exposure and image bloat.

---

## ⚙️ Configuration Reference

Key environment variables in [`.env.example`](./.env.example):

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `8000` | Microservice listening port |
| `LOG_LEVEL` | `info` | Logging verbosity (`debug`, `info`, `warning`, `error`; case-normalized) |
| `JWT_SECRET` | *(Dev default)* | Shared HMAC-SHA256 secret key matching Core API (`core-api-secrets`) |
| `LLM_BASE_URL` | `https://openrouter.ai/api/v1` | OpenAI-compatible inference endpoint |
| `LLM_API_KEY` | *(Secret)* | Secret API key for chosen LLM provider |
| `LLM_MODEL` | `meta-llama/llama-3.1-70b-instruct` | LLM model identifier |
| `MOCK_LLM_MODE` | `true` | Offline deterministic mock toggle for CI |
| `CORE_API_URL` | `http://core-api:8080` | Core API Modular Monolith URL |
| `TRACKING_API_URL` | `http://tracking-api:8081` | Tracking Service URL |
| `AI_SERVICE_ROLE_TOKEN` | `dev-internal-secret-key-123` | Shared secret for internal service calls |
| `AI_RATE_LIMIT_RPM` | `20` | Max chat requests per minute per IP |
| `MCP_REQUIRE_AUTH` | `false` | Enforce API key / Bearer token on FastMCP SSE handshake (`/mcp`) |

---

### Stream errors
`POST /api/v1/ai/chat/stream` answers `200` and reports failures as an `event: error` frame (the headers are already sent). The cause is now logged (`swiftdrop.ai_assistant.chat`, with stack trace). If the LLM adapter already sent a specific error frame (`UPSTREAM_SERVICE_UNAVAILABLE`, `RATE_LIMIT_EXCEEDED`), no second `INTERNAL_STREAM_ERROR` frame follows. When production shows `INTERNAL_STREAM_ERROR`, read the pod log for the exception and check `LLM_API_KEY`, `LLM_MODEL` and the 15 s timeout.

## 🔒 Security & Invariants

1. **Zero Database Access:** No SQL connection strings or database drivers exist in this codebase.
2. **Read-Only Tools:** The assistant cannot mutate parcel states or create unauthorized bookings.
3. **Decoupled Healthchecks:** `/health/live` and `/health/ready` evaluate local state only, preventing cascading restart failures.
4. **Least Privilege Container:** Executes under an unprivileged user (`appuser`, UID 10001).
5. **Strict Auth Boundary:** Offline mock authorization bypass is strictly gated to `development` and `test` environments.
6. **W3C CORS Compliance:** Explicitly configured origin validation and regex matching preventing insecure wildcard origin reflections.
7. **Admin Policy Editor (`/api/v1/ai/admin/policies`):** Strictly enforces `ADMIN` RBAC (`401`/`403`), rate limiting, atomic `os.replace()` writes to `POLICY_FILE_PATH` (seeding from `src/tools/company_policies.md` when configured on a persistent volume), SHA-256 `ETag` / `If-Match` optimistic concurrency (`412`), and immediate `policy_tool` cache invalidation.

---

## 📐 Engineering Principles & Best Practices Refactoring

Following a comprehensive repository audit against DRY, KISS, YAGNI, SOLID, and SoC:
- **DRY (Don't Repeat Yourself):**
  - **Unified Fallback Tariff Formula:** Centralized mathematical calculation (`calculate_fallback_pricing`) shared identically across `pricing_tool` and `mock_adapter`.
  - **Tool Name Aliasing:** Unified tool registry (`register_tool(..., aliases=[...])`) reconciling FastMCP and REST tool conventions without adapter duplication.
  - **Deduplicated SSE Framing:** Unified `StreamChunkEvent.to_sse_frame` delegating to root `to_sse_frame()`.
  - **Single Source of Truth Versioning:** Canonical service version (`2.5.1`) anchored in `src/__init__.py` and inherited across `pyproject.toml`, FastAPI metadata, and health telemetry.
- **Separation of Concerns (SoC):**
  - **Decoupled Postal Directory:** Extracted 171 static geographic records out of Python source code into co-located asset `src/core/data/postal_directory.json`.
- **KISS & Modern Concurrency:**
  - **AsyncIO Lock Simplification:** Modern `asyncio.Lock()` binding cleanly to running loops in `policy_tool.py`, eliminating legacy loop-check workarounds.
  - **Context & Persistence Helpers:** Factored out `_build_execution_context` and `_persist_session_turn` within `ChatService`.
- **Zero Regression Verification:**
  - All 271 unit, integration, security, and benchmark tests verified passing with zero output drift and equal or faster runtime.

---

## 👤 Module Ownership
- **Primary Owner:** Member 10 — AI Assistant/MCP & Cross-Workflow Quality
- **Specification:** [`LIVING_DOCUMENT.md`](./LIVING_DOCUMENT.md)
- **API Reference:** [`API.md`](./API.md)
