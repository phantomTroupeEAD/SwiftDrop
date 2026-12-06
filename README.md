<div align="center">

![SwiftDrop Hero Banner](docs/assets/swiftdrop-banner.svg)

<br />

<img src="docs/assets/swiftdrop-logo.svg" alt="SwiftDrop Logo" width="64" height="64" />

# SwiftDrop
### Enterprise Parcel Delivery & Courier Management Platform

[![CI Quality Gates](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Master E2E Gate](https://img.shields.io/badge/E2E-Playwright_%2B_Schemathesis-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)](.github/workflows/e2e.yml)
[![Security Scans](https://img.shields.io/badge/Security-Trivy_%7C_govulncheck_%7C_TruffleHog-E11D48?style=for-the-badge&logo=shield&logoColor=white)](.github/workflows/security.yml)
[![Go Version](https://img.shields.io/badge/Go-1.22+-00ADD8?style=for-the-badge&logo=go&logoColor=white)](https://go.dev/)
[![Frontend](https://img.shields.io/badge/Frontend-React_18_%7C_TypeScript_%7C_Tailwind-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](web/README.md)
[![Database](https://img.shields.io/badge/Persistence-PostgreSQL_16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](core-api/migrations/README.md)
[![Event Bus](https://img.shields.io/badge/Event_Bus-RabbitMQ_3.13-FF6600?style=for-the-badge&logo=rabbitmq&logoColor=white)](services/messaging/README.md)
[![AI Service](https://img.shields.io/badge/AI_Assistant-FastAPI_%7C_MCP-009688?style=for-the-badge&logo=fastapi&logoColor=white)](services/ai-assistant/README.md)

<p align="center">
  A high-throughput, fault-tolerant logistics and parcel lifecycle platform built around <strong>Domain-Driven Design (DDD)</strong> principles: an authoritative Go modular monolith, read-optimized SSE tracking projections, transactional outbox messaging, an offline-capable Courier PWA, a unified multi-role React SPA, and a sandboxed FastAPI/MCP AI assistant.
</p>

[System Architecture](#1-system-architecture--topology) •
[Portals & Capabilities](#2-multi-role-portals--platform-capabilities) •
[Domain Ownership](#3-10-member-capability-ownership-matrix) •
[Parcel Lifecycle](#4-canonical-parcel-state-machine) •
[Quick Start](#7-local-development--quick-start) •
[CI/CD & Testing](#8-automated-quality-gates-cicd--testing) •
[Docs Index](#11-reference-documentation--baseline-specifications)

</div>

---

## Executive Summary

**SwiftDrop** replaces fragmented spreadsheets and manual dispatch boards with an automated, auditable, and resilient end-to-end courier operations platform:

- **B2C Customer Self-Service Portal (`/portal/*`):** Instant tariff estimation across Sri Lanka's 25 districts and postal code centroids, guided parcel booking with idempotency protection, recipient management, live milestone tracking, and downloadable official delivery receipts.
- **Public & Real-Time SSE Tracking (`/track`):** Read-optimized tracking projection service powering low-latency Server-Sent Events (SSE) streams with Redis Pub/Sub cross-pod fan-out and strict `SEC-009` recipient PII masking.
- **Offline-Resilient Courier PWA (`/courier`):** Mobile-first Progressive Web App for shift management, QR barcode scanning, stop sequencing, delivery failure logging, digital signature pad & compressed photo proof-of-delivery (MinIO S3), backed by an **IndexedDB offline queue** with automatic reconnect synchronization.
- **Dispatcher Operations Board (`/ops/dispatch`):** Live zone workload visibility, courier fleet capacity monitoring, batch assignment, and route exception handling.
- **Admin Operations Console (`/ops/*`):** Executive KPI overview, delivery zone & pricing tariff governance, merchant approval & API key oversight, user RBAC administration, parcel system settings, and immutable audit log explorer.
- **B2B Merchant Programmatic Integration (`/merchant/*`):** Self-service merchant onboarding, scoped API key issuance (`X-API-Key`), programmatic order creation, and HMAC-SHA256 signed, SSRF-defended webhook delivery with exponential backoff and DLQ handling.
- **Sandboxed AI Assistant & MCP Server:** Python/FastAPI streaming assistant executing strictly read-only Model Context Protocol (MCP) tools (`track_parcel`, `estimate_shipping_fee`, `lookup_postal_code`, `get_my_active_parcels`, `explain_company_policies`) through approved Core/Tracking APIs with zero direct database access.

---

## 1. System Architecture & Topology

SwiftDrop balances the operational simplicity and strong transactional consistency of a **Go Modular Monolith** with the independent scalability of dedicated projection, messaging, and AI services.

### 1.1 Full System Architecture Blueprint

<div align="center">

![SwiftDrop Architecture Blueprint](docs/intial/swiftdrop.png)

*Figure 1.1: SwiftDrop System Architecture Blueprint & Service Boundaries.*

</div>

```mermaid
flowchart TD
    Clients["External Clients<br/>Customer · Merchant · Courier PWA · Dispatcher · Admin · B2B API"]

    subgraph EdgeTier ["Edge & Ingress Tier"]
        CF["Cloudflare DNS & Edge Proxy<br/>(DDoS · WAF · Edge TLS)"]
        GW["Traefik API Gateway / Ingress<br/>(TLS · Path Routing · Rate Limiting · CORS)"]
        WEB["Web SPA (React 18 + Vite + Nginx)<br/>(6 Role-Scoped Portals)"]
        CF --> GW
        GW --> WEB
    end

    subgraph CoreTier ["Core Application Tier"]
        subgraph Monolith ["Go Core API — Modular Monolith (:8080)"]
            IAM["identity<br/>Auth · JWT · OTP · RBAC"]
            PAR["parcels<br/>Aggregate Root · Lifecycle"]
            PRC["pricing<br/>Tariffs · Fee Quotes"]
            DSP["dispatch<br/>Fleet · Shifts · Board"]
            DEL["delivery<br/>POD · Failures · MinIO"]
            MRC["merchants<br/>B2B · API Keys · Webhooks"]
            ADM["admin<br/>Zones · Settings · Audit"]
            NTF["notifications<br/>In-App Feed · Unread"]
            EVT["events<br/>Transactional Outbox Writer"]
            PLT["platform<br/>PG Pool · Middleware · Auth"]
        end

        TRK["Tracking API Service (:8081)<br/>(Read Projections · SSE Streams · PII Masking)"]
        AIA["AI Assistant & MCP Service (:8000 / :8002)<br/>(FastAPI · SSE Chat · Read-Only MCP Tools)"]
    end

    subgraph AsyncTier ["Asynchronous Messaging Tier"]
        OBR["Outbox Relay Daemon (Singleton)<br/>(Transactional Poller · Publisher Confirms)"]
        WKR["Event Worker Service (KEDA-Scaled)<br/>(Idempotent Consumers · Emails · Webhooks · DLQ)"]
    end

    subgraph DataTier ["Authoritative Persistence & Infrastructure"]
        PG[("PostgreSQL 16<br/>Business State · Status History · Outbox")]
        MQ[["RabbitMQ 3.13<br/>Topic Exchange (swiftdrop.events.topic) + DLQ"]]
        RD[("Redis 7<br/>SSE Pub/Sub Fan-Out")]
        S3[("MinIO / S3<br/>POD Photos & Signatures")]
        SMTP["Mailpit / SMTP<br/>OTP & Status Emails"]
    end

    Clients --> CF
    GW -->|"/api/v1/*"| Monolith
    GW -->|"/api/v1/tracking/*"| TRK
    GW -->|"/api/v1/ai/*"| AIA

    Monolith --> PG
    DEL --> S3
    IAM --> SMTP
    TRK --> PG
    TRK <--> RD
    AIA -->|Authorized REST| Monolith
    AIA -->|Public REST| TRK

    OBR -->|Polls Unpublished| PG
    OBR -->|Publishes Confirmed| MQ
    MQ -->|Consumes| WKR
    WKR -->|Dedup & Delivery Logs| PG
    WKR -->|Publishes Live Updates| RD
    WKR -->|Sends Emails| SMTP
    WKR -->|Signed HMAC Webhooks| Clients
```

### 1.2 Clean / Hexagonal Layering Inside Core API Modules

Within every bounded context in `core-api/internal/<module>/`, strict inward-only dependencies are mechanically enforced by `golangci-lint` (`depguard`):

```mermaid
flowchart LR
    T["transport/<br/>HTTP Handlers · DTOs · Validation · Swagger"] --> A["application/<br/>Use Cases · Tx Boundaries · Port Interfaces"]
    I["infrastructure/<br/>PostgreSQL Repos · Outbox Writer · S3/SMTP"] -.->|implements ports| A
    A --> D["domain/<br/>Aggregates · Entities · Value Objects · Errors<br/>(ZERO external imports)"]
```

- **`domain/`:** Pure business logic, aggregate roots, value objects, and domain errors. **Strictly prohibited** from importing `net/http`, `database/sql`, RabbitMQ, or any framework package.
- **`application/`:** Use cases, command/query handlers, transaction orchestration, and repository/gateway port interfaces.
- **`infrastructure/`:** Concrete PostgreSQL repositories, outbox writers, MinIO/SMTP adapters, and external clients.
- **`transport/`:** Thin HTTP handlers, request parsing, RBAC enforcement, DTO mapping, and `swag` OpenAPI annotations.

### 1.3 Transactional Outbox & Real-Time SSE Event Flow

```mermaid
sequenceDiagram
    autonumber
    actor Courier as Courier PWA
    participant Core as Core API (Delivery/Parcels)
    participant PG as PostgreSQL 16
    participant Relay as Outbox Relay (Singleton)
    participant MQ as RabbitMQ Topic Exchange
    participant Worker as Event Worker (Idempotent)
    participant Redis as Redis Pub/Sub
    participant Track as Tracking API (SSE)
    actor Customer as Customer Browser

    Courier->>Core: POST /api/v1/deliveries/{id}/complete (Idempotency-Key)
    Core->>PG: BEGIN TX
    Core->>PG: Validate Parcel Aggregate & UPDATE parcels
    Core->>PG: INSERT parcel_status_history (immutable audit)
    Core->>PG: INSERT outbox_events (status = PENDING)
    Core->>PG: COMMIT TX
    Core-->>Courier: 200 OK (Delivered)

    Relay->>PG: Poll unpublished outbox_events
    Relay->>MQ: Publish parcel.delivered (Publisher Confirm)
    Relay->>PG: Mark outbox_events PUBLISHED

    MQ->>Worker: Deliver message
    Worker->>PG: Check processed_events (idempotency guard)
    par Downstream Side-Effects
        Worker->>Redis: PUBLISH tracking:{tracking_number}
        Worker->>PG: INSERT user_notifications
        Worker-->>Customer: Email / Signed Merchant Webhook
    end
    Redis-->>Track: Fan-out milestone event
    Track-->>Customer: SSE data frame (live status update)
```

### 1.4 Kubernetes Workload Scaling Rules

| Workload | Kind | Scaling Strategy | Key Invariant |
| :--- | :--- | :--- | :--- |
| **Core API** | `Deployment` | Horizontal Pod Autoscaler (stateless) | Zero local session state; $\text{Replicas}_{\max} \times \text{MaxOpenConns} \le \text{PG MaxConnections}$; 20s graceful `SIGTERM` drain. |
| **Tracking API** | `Deployment` | Horizontal Pod Autoscaler (stateless) | Emits `X-Accel-Buffering: no`, 15s SSE keepalive pings, Redis Pub/Sub cross-pod fan-out. |
| **Web SPA** | `Deployment` | Horizontal Pod Autoscaler (stateless) | Static Nginx bundle with SPA fallback & immutable hashed asset caching. |
| **AI Assistant** | `Deployment` | Horizontal Pod Autoscaler (stateless) | Strictly read-only MCP tool execution over Core/Tracking HTTP APIs. |
| **Event Worker** | `Deployment` | **KEDA** (`ScaledObject` on RabbitMQ queue depth) | All consumers strictly idempotent via `processed_events` deduplication table. |
| **Outbox Relay** | `Deployment` | **Strict Singleton (`replicas: 1`)** | Never horizontally scaled without distributed leader election to guarantee ordered relay. |
| **PostgreSQL & RabbitMQ** | `StatefulSet` | Single primary + `volumeClaimTemplates` (`local-path`) | Durable persistent storage; never deployed as stateless Deployments. |

---

## 2. Multi-Role Portals & Platform Capabilities

The unified React/TypeScript SPA (`web/`) scopes accent palettes and navigation via `[data-role]` presets governed by [`web/design.md`](web/design.md) and enforced at build time by `npm run lint:ui`:

| Role Preset | Primary Routes | Key Capabilities |
| :--- | :--- | :--- |
| **`PUBLIC`** | `/`, `/track`, `/auth/login`, `/auth/register`, `/auth/forgot-password` | Marketing landing, unauthenticated tracking (`SEC-009` masked), email/password & unified Google Sign-In, OTP verification. |
| **`CUSTOMER`** | `/portal/dashboard`, `/portal/book`, `/portal/track`, `/portal/notifications` | Live fee estimator, guided booking wizard, shipment history & search, official delivery receipts, embedded AI Assistant drawer. |
| **`MERCHANT`** | `/merchant/dashboard`, `/merchant/orders`, `/merchant/api-keys`, `/merchant/webhooks`, `/merchant/docs` | Bulk/API order management, API key lifecycle (`X-API-Key`), SSRF-validated webhook endpoints & delivery logs, interactive API docs. |
| **`COURIER`** | `/courier` (PWA: Stops · Scan · Activity · Shift) | Shift toggle, stop list with zone/status filters, QR scanner, signature/photo POD sheets, **IndexedDB offline queue & auto-sync**. |
| **`DISPATCHER`** | `/ops/dispatch` | Live dispatch board, unassigned parcel queue, scrollable courier fleet panel with capacity meters, single & batch assignment. |
| **`ADMIN`** | `/ops/overview`, `/ops/shipments`, `/ops/zones`, `/ops/pricing`, `/ops/merchants`, `/ops/users`, `/ops/settings`, `/ops/audit` | Executive KPIs, full shipment lookup, delivery zone & pricing tariff CRUD, merchant approvals, user RBAC & soft-delete, system settings, audit logs. |

---

## 3. 10-Member Capability Ownership Matrix

Every team member owns a bounded capability and maintains co-located living documentation (`README.md` and `API.md`):

| Member | Domain Capability | Primary Scope & Responsibilities | Code Path | Living Documentation |
| :---: | :--- | :--- | :--- | :---: |
| **01** | **Identity, Access & Security** | Auth, JWT + refresh rotation, Google OAuth, email OTP, RBAC, tenant isolation, user soft-delete. | `core-api/internal/identity/` | [README](core-api/internal/identity/README.md) · [API](core-api/internal/identity/API.md) |
| **02** | **Parcel Management & Pricing** | Parcel aggregate root, state machine, booking idempotency, postal centroids, volumetric/zone tariffs. | `core-api/internal/parcels/`<br>`core-api/internal/pricing/` | [Parcels README](core-api/internal/parcels/README.md) · [API](core-api/internal/parcels/API.md)<br>[Pricing README](core-api/internal/pricing/README.md) · [API](core-api/internal/pricing/API.md) |
| **03** | **Dispatch, Couriers & Delivery POD** | Courier profiles, shift status, fleet capacity, dispatch board, delivery attempts, photo/signature POD. | `core-api/internal/dispatch/`<br>`core-api/internal/delivery/` | [Dispatch README](core-api/internal/dispatch/README.md) · [API](core-api/internal/dispatch/API.md)<br>[Delivery README](core-api/internal/delivery/README.md) · [API](core-api/internal/delivery/API.md) |
| **04** | **Merchant Integration** | B2B merchant onboarding, approval workflow, scoped API keys, HMAC webhooks, SSRF guard. | `core-api/internal/merchants/` | [README](core-api/internal/merchants/README.md) · [API](core-api/internal/merchants/API.md) |
| **05** | **Tracking API & Real-Time Updates** | Read-optimized tracking projection service, SSE live streams, Redis fan-out, public PII masking. | `services/tracking/` | [README](services/tracking/README.md) · [API](services/tracking/API.md) |
| **06** | **Customer & Merchant Frontend** | React/TypeScript SPA: booking wizard, public & private tracking, merchant console, notifications. | `web/src/features/customer-merchant/`<br>`core-api/internal/notifications/` | [Web README](web/README.md)<br>[Notifications README](core-api/internal/notifications/README.md) · [API](core-api/internal/notifications/API.md) |
| **07** | **Dispatcher/Admin UI & API Gateway** | Dispatcher board, Courier PWA, Admin console, admin domain APIs, Traefik edge gateway. | `web/src/features/dispatcher-admin/`<br>`core-api/internal/admin/`<br>`deploy/gateway/` | [Web README](web/README.md)<br>[Admin README](core-api/internal/admin/README.md) · [API](core-api/internal/admin/API.md)<br>[Gateway README](deploy/gateway/README.md) |
| **08** | **Event-Driven Backend & Integrations** | Transactional outbox writer & relay, RabbitMQ broker, idempotent event worker, webhooks & DLQ. | `core-api/internal/events/`<br>`services/messaging/` | [Events README](core-api/internal/events/README.md)<br>[Messaging README](services/messaging/README.md) |
| **09** | **DevOps, Kubernetes & Observability** | Docker Compose, K3s/Kustomize manifests, KEDA, Prometheus/Grafana stack, CI/CD pipelines. | `deploy/`, `.github/workflows/` | [Deploy README](deploy/README.md) |
| **10** | **AI Assistant/MCP & Cross-Workflow QA** | Python/FastAPI assistant, read-only MCP server, 3-tier Playwright E2E & Schemathesis fuzzing. | `services/ai-assistant/`<br>`tests/e2e/` | [AI README](services/ai-assistant/README.md) · [API](services/ai-assistant/API.md)<br>[E2E README](tests/e2e/README.md) |

---

## 4. Canonical Parcel State Machine

To prevent invalid business transitions, the parcel lifecycle is strictly guarded by the `Parcel` aggregate root in `core-api/internal/parcels/domain/`. **Direct, unvalidated SQL updates modifying parcel status columns are strictly prohibited** (enforced by `core-api/migrations/sql_guard_test.go` and architectural review).

```mermaid
stateDiagram-v2
    [*] --> CREATED: Parcel Booked (Customer / Merchant)
    CREATED --> ASSIGNED: Dispatcher assigns courier
    CREATED --> CANCELLED: Sender / Admin cancels
    ASSIGNED --> PICKED_UP: Courier collects & scans parcel
    ASSIGNED --> CANCELLED: Cancelled before pickup
    PICKED_UP --> IN_TRANSIT: Scanned into sorting hub / transit
    IN_TRANSIT --> OUT_FOR_DELIVERY: Courier starts delivery run
    OUT_FOR_DELIVERY --> DELIVERED: Proof captured (Photo / Signature)
    OUT_FOR_DELIVERY --> ATTEMPT_FAILED: Recipient unavailable / Address issue
    ATTEMPT_FAILED --> OUT_FOR_DELIVERY: Re-attempt scheduled (Attempts < 3)
    ATTEMPT_FAILED --> RETURNED: Max attempts reached (Attempts >= 3)
    DELIVERED --> [*]
    RETURNED --> [*]
    CANCELLED --> [*]
```

### 4.1 Transactional Invariant Execution Pipeline
Every parcel state mutation executes inside a single PostgreSQL transaction (`*sql.Tx`):
1. **Transport Layer:** Parses JSON/multipart payload, validates syntax, authenticates JWT or `X-API-Key`, and enforces RBAC + tenant ownership.
2. **Application Layer:** Opens `*sql.Tx`, enforces `Idempotency-Key` deduplication where required, and loads the `Parcel` aggregate root.
3. **Domain Layer:** Validates transition legality, courier assignment ownership, and proof-of-delivery invariants.
4. **Atomic Commit:** Persists updated `parcels` row, appends immutable `parcel_status_history` audit row, and inserts `outbox_events` row in one commit.
5. **Async Relay:** Outbox Relay polls committed rows and publishes persistent events to RabbitMQ with publisher confirms.

---

## 5. AI Coding Agent Governance & Living Documentation

SwiftDrop enforces strict machine-actionable engineering rules in **[`AGENTS.md`](AGENTS.md)** across four progressive layers:

- **Layer 1 — Universal Rules (`AGENTS.md`):** Architecture, DDD layer isolation, security guardrails, and React/shadcn UI token rules.
- **Layer 2 — Domain & Interface Contracts:** Bounded contexts (`docs/architecture/`), OpenAPI specs (`core-api/docs/swagger.json`), sequential SQL migrations (`core-api/migrations/`), and versioned event contracts (`docs/contracts/`).
- **Layer 3 — Automated Enforcement:** `golangci-lint` (`depguard`, `gosec`, `revive`), `npm run lint:ui`, `swag` sync check, Schemathesis OpenAPI fuzzing, and 3-tier Playwright E2E gates.
- **Layer 4 — Human Domain Ownership:** Pull requests require sign-off from the assigned capability owner.

**Multi-Tool Entry Points:**
- Claude Code: [`CLAUDE.md`](CLAUDE.md)
- Cursor IDE: [`.cursor/rules/swiftdrop.mdc`](.cursor/rules/swiftdrop.mdc) · [`.cursorrules`](.cursorrules)
- GitHub Copilot: [`.github/copilot-instructions.md`](.github/copilot-instructions.md)

---

## 6. Repository Directory Layout

```text
swiftdrop/
├── AGENTS.md                                # Authoritative AI coding agent rulebook
├── CLAUDE.md                                # Claude Code quick-start & runbook
├── Makefile                                 # Unified Docker, build, swagger & test targets
├── README.md                                # Project overview, architecture & setup guide
├── .golangci.yml                            # Go linter & depguard architectural rules
├── .github/workflows/
│   ├── ci.yml                               # Core Go, Web, Services, Docker & Manifest CI
│   ├── e2e.yml                              # Live Gateway, Schemathesis Fuzzing & 3-Tier E2E
│   ├── security.yml                         # Trivy CVE, govulncheck, npm audit & TruffleHog
│   ├── release-images.yml                   # Multi-service container image release pipeline
│   └── deploy.yml                           # K3s / Kubernetes deployment workflow
├── core-api/                                # Authoritative Go Modular Monolith
│   ├── cmd/api/                             # HTTP server entrypoint & wiring (README.md)
│   ├── cmd/migrate/                         # Standalone SQL migration runner
│   ├── docs/                                # Generated OpenAPI / Swagger 2.0 specification
│   ├── internal/
│   │   ├── admin/                           # Zones, settings, audit & reports (README.md, API.md)
│   │   ├── delivery/                        # Delivery attempts, POD & MinIO (README.md, API.md)
│   │   ├── dispatch/                        # Courier profiles, shifts & board (README.md, API.md)
│   │   ├── events/                          # Transactional outbox writer & envelopes (README.md)
│   │   ├── identity/                        # Auth, JWT, Google OAuth, OTP & RBAC (README.md, API.md)
│   │   ├── merchants/                       # B2B tenants, API keys & webhooks (README.md, API.md)
│   │   ├── notifications/                   # In-app user notifications feed (README.md, API.md)
│   │   ├── parcels/                         # Parcel aggregate & state machine (README.md, API.md)
│   │   ├── platform/                        # PG pool, auth middleware, HTTP helpers (README.md)
│   │   └── pricing/                         # Tariff engine, zones & centroids (README.md, API.md)
│   ├── migrations/                          # 26 sequential up/down SQL migrations (README.md)
│   └── tests/                               # Cross-module & OpenAPI contract tests (README.md)
├── services/
│   ├── tracking/                            # Read-optimized SSE projection service (README.md, API.md)
│   ├── messaging/                           # Outbox Relay & Event Worker daemons (README.md)
│   └── ai-assistant/                        # Python/FastAPI assistant & MCP server (README.md, API.md)
├── web/                                     # Unified React 18 / TypeScript / Tailwind SPA (README.md)
│   ├── design.md                            # Frozen Apple HIG + shadcn design governance
│   └── src/
│       ├── app/                             # Router, AuthContext & role guards
│       ├── shared/                          # Frozen shadcn UI primitives, HTTP client & tokens
│       └── features/                        # auth, courier, customer-merchant, dashboards, dispatcher-admin, landing, notifications
├── tests/
│   └── e2e/                                 # 3-Tier Playwright E2E suite & RBAC matrix (README.md)
├── deploy/
│   ├── docker-compose.yml                   # Local full-stack Docker Compose orchestration
│   ├── gateway/                             # Traefik routing, rate limiting & TLS (README.md)
│   ├── kubernetes/                          # K3s / Kustomize manifests & KEDA scalers
│   ├── observability/                       # Prometheus, Grafana & Loki configs
│   ├── overlays/                            # Environment-specific Kustomize overlays
│   ├── postgres/                            # Postgres init roles & DB hardening scripts
│   └── seeds/                               # Optional sample operational SQL seed data
├── docs/
│   ├── assets/                              # Official SwiftDrop SVG logo & hero banner
│   ├── architecture/                        # Domain boundaries, ADRs, ERD & sequence diagrams
│   ├── contracts/                           # REST conventions, event schemas, pricing & webhooks
│   ├── operations/                          # Env vars, local dev, deployment & incident runbooks
│   ├── security/                            # Threat model & security controls (SEC-001..017)
│   └── testing/                             # Master test strategy & traceability matrix
└── scripts/
    ├── verify.sh / verify.ps1               # Pre-commit verification (secrets, gofmt, lint, tests)
    └── make.ps1                             # Windows PowerShell equivalent of Makefile targets
```

---

## 7. Local Development & Quick Start

Choose between two local workflows:
- **Option A — Full Stack in Docker:** One command starts every service behind Traefik. Best for end-to-end testing and demos.
- **Option B — Hybrid Local Development:** Docker runs only infrastructure (Postgres, RabbitMQ, Redis, Mailpit, MinIO) while you run your active service from source with live reload.

### 7.1 Prerequisites

| Tool | Version | Needed for |
| :--- | :--- | :--- |
| **Git** | Any recent | Source control |
| **Docker Desktop (Compose v2)** | 24+ | Option A & Option B |
| **Go** | 1.22+ | `core-api`, `services/messaging`, `services/tracking` (Option B) |
| **Node.js & npm** | 20+ | `web`, `tests/e2e` |
| **Python** | 3.11+ | `services/ai-assistant` (Option B) |
| **golangci-lint** | v1.64.8 | Optional local linting (matches CI) |

> **Windows Tip:** Use **Git Bash** for `.sh` scripts and `make`, or run `.\scripts\make.ps1 <target>` directly in PowerShell (`up`, `down`, `ps`, `logs`, `seed`, `reset`).

### 7.2 Clone & Configure

```bash
git clone https://github.com/phantomTroupeEAD/SwiftDrop.git
cd SwiftDrop
git switch dev                         # feature branches branch from dev

cp deploy/.env.example deploy/.env     # optional: built-in local defaults work out of the box
```

> Docker Compose reads `deploy/.env` (not a root `.env`). Never commit real secrets.

### 7.3 Option A: Full Stack in Docker

```bash
make up            # PowerShell: .\scripts\make.ps1 up
make ps            # wait until all services report "healthy"
make seed          # optional: loads sample operational seed data
```

Migrations run automatically via `core-api-migrate` before `core-api` starts.

| Service / Tool | Local URL | Notes |
| :--- | :--- | :--- |
| **Web App (via Traefik Gateway)** | http://localhost | Recommended entrypoint |
| **Web App (direct)** | http://localhost:3000 | Direct Vite/Nginx container |
| **Core API & Swagger UI** | http://localhost:8080 · [Swagger UI](http://localhost:8080/swagger/) | Health: `/health/live`, `/health/ready` |
| **Tracking API (SSE)** | http://localhost:8081 | Real-time tracking & public lookup |
| **AI Assistant & MCP Server** | http://localhost:8000 · MCP: `:8002` | FastAPI SSE + FastMCP |
| **Mailpit (Email Catcher)** | http://localhost:8025 | Captures OTP & notification emails |
| **RabbitMQ Management** | http://localhost:15672 | `swiftdrop` / `swiftdrop_dev` |
| **MinIO S3 Console** | http://localhost:9001 | `minioadmin` / `minioadmin` |
| **Traefik Dashboard** | http://127.0.0.1:8090 | Active routers & middlewares |
| **PostgreSQL 16** | `localhost:5433` | `swiftdrop` / `swiftdrop_dev_password` / `swiftdrop_db` |

Optional observability stack (Prometheus `:9090` + Grafana `:3001`, `admin`/`admin`):
```bash
docker compose -f deploy/docker-compose.yml --profile observability up -d
```

### 7.4 Seeded Local Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@swiftdrop.local` | `AdminPassword123!` |
| **Dispatcher** | `dispatcher@swiftdrop.local` | `Dispatcher123!` |
| **Courier** | `courier@swiftdrop.local` | `CourierPassword123!` |
| **Merchant** | `merchant@vendor.com` | `Merchant123!` |
| **Customer** | `customer@swiftdrop.local` | `CustomerPassword123!` |

> Local-only demo credentials. Registration and password-reset OTP codes are logged by `core-api` (or delivered to Mailpit at `:8025` when `SMTP_HOST` is configured).

### 7.5 Option B: Hybrid Service Development

```bash
# 1. Start infrastructure only
docker compose -f deploy/docker-compose.yml up -d postgres rabbitmq redis mailpit minio

# 2. Run Core API (auto-applies pending migrations)
cd core-api
export DATABASE_URL="postgres://swiftdrop:swiftdrop_dev_password@localhost:5433/swiftdrop_db?sslmode=disable"
go run ./cmd/api

# 3. Run Web SPA with live reload (set SWIFTDROP_CORE_API_URL to disable demo-only mode)
cd web
npm install
echo "SWIFTDROP_CORE_API_URL=http://127.0.0.1:8080" > .env.local
npm run dev
```

- **Tracking API:** `cd services/tracking && go run ./cmd/tracking` (`:8081`)
- **Messaging (Outbox Relay + Event Worker):** see [`services/messaging/README.md`](services/messaging/README.md)
- **AI Assistant:** `cd services/ai-assistant && pip install -r requirements.txt && uvicorn src.main:app --port 8000 --reload` (use `MOCK_LLM_MODE=true USE_MOCK_UPSTREAM=true` without an LLM key)

### 7.6 Troubleshooting

| Symptom | Resolution |
| :--- | :--- |
| `port is already allocated` | Stop the conflicting service or override the port in `deploy/.env` (e.g., `POSTGRES_PORT`). |
| Login succeeds in Option B but API calls fail | Add `SWIFTDROP_CORE_API_URL=http://127.0.0.1:8080` to `web/.env.local` and restart `npm run dev`. |
| Container stays `unhealthy` | Inspect logs via `docker compose -f deploy/docker-compose.yml logs <service>`. |
| Stale schema or failed migration | Run `make reset && make up` (**deletes all local Docker volume data**). |
| `go test -race` fails on Windows (`0xc0000139`) | Run `go test ./...` without `-race` locally; Linux CI runs full `-race` detection. |

---

## 8. Automated Quality Gates, CI/CD & Testing

### 8.1 Local Verification Suite

```bash
./scripts/verify.sh          # Linux / macOS
.\scripts\verify.ps1         # Windows PowerShell

# Targeted suites
cd core-api && go test ./...
cd web && npm run build                              # lint:ui + tsc + vite build
cd tests/e2e && npm install && npx playwright test   # requires live Option A stack
```

### 8.2 GitHub Actions Pipelines (18 Automated PR Checks)

| Workflow | Scope & Enforced Gates |
| :--- | :--- |
| **[`ci.yml`](.github/workflows/ci.yml)** | Go Quality & Architecture (`gofmt`, `golangci-lint` + `depguard`, `swag` sync, `-race` tests), Web Build/Typecheck/`lint:ui`, Tracking/Messaging/AI tests, E2E Mock Quality Gate, Compose & K8s Manifest Validation, and all 5 Docker Builds. |
| **[`e2e.yml`](.github/workflows/e2e.yml)** | Boots full live Docker Compose stack behind Traefik, runs **Schemathesis OpenAPI Contract Fuzzing**, **3-Tier Playwright E2E** (Master RBAC & Button Matrix, Core Flows, Resiliency/Offline PWA/Concurrency/Chaos DLQ), and **Cross-Engine Firefox & WebKit** verification. |
| **[`security.yml`](.github/workflows/security.yml)** | Trivy repository/filesystem CVE scan, `govulncheck`, Node/Frontend dependency audit, and TruffleHog verified secret scanning. |
| **[`release-images.yml`](.github/workflows/release-images.yml)** | Builds and publishes versioned multi-service container images to the registry. |
| **[`deploy.yml`](.github/workflows/deploy.yml)** | Automated Kubernetes/K3s rollout with health verification. |

---

## 9. API Design Conventions

All HTTP endpoints conform to [`docs/contracts/api-conventions.md`](docs/contracts/api-conventions.md):
- **Versioning:** Scoped under `/api/v1/`.
- **Success Envelopes:** Single resource `{"data": { ... }}`; paginated list `{"data": [ ... ], "meta": { "page": 1, "per_page": 20, "total_items": 142 }}`.
- **Error Envelope:** Structured code, human message, `correlation_id`, UTC timestamp, and field-level `details`:
```json
{
  "error": {
    "code": "PARCEL_INVALID_TRANSITION",
    "message": "Cannot transition parcel from DELIVERED to OUT_FOR_DELIVERY",
    "correlation_id": "corr_c8a9f24e-7b12-4f33-912a",
    "timestamp": "2026-10-21T13:30:00Z",
    "details": [
      { "field": "status", "issue": "Terminal state reached; transitions disallowed" }
    ]
  }
}
```
- **Idempotency:** Critical mutations (`POST /api/v1/parcels`, `POST /api/v1/deliveries/{id}/complete`) accept `Idempotency-Key: <uuid-v4>` to guarantee retry safety.
- **OpenAPI / Swagger:** Every `core-api` HTTP handler carries `swag` annotations synced into [`core-api/docs/swagger.json`](core-api/docs/swagger.json) via `make swagger`.

---

## 10. Team Workflow & Contribution Rules

1. **Branching:** Create short-lived branches from `dev` (`feat/<topic>`, `fix/<issue>`, `docs/<topic>`). Promote `dev` → `main` via verified pull requests.
2. **Order of Precedence:**
   $$\text{SRS} \ > \ \text{Approved Contracts} \ > \ \text{Engineering Standards} \ > \ \text{AGENTS.md} \ > \ \text{Existing Code}$$
3. **Owner Review Gate:** Contract changes (DTOs, migrations, event schemas) require designated domain owner approval.
4. **Living Documentation:** Code changes must synchronously update co-located `README.md`, `API.md`, and Swagger docs.

---

## 11. Reference Documentation & Baseline Specifications

### Core Baselines & Governance
- **Requirements Specification (`SWD-SRS-001`):** [`docs/intial/SwiftDrop_SRS_v1.md`](docs/intial/SwiftDrop_SRS_v1.md)
- **Engineering Standards:** [`docs/intial/SwiftDrop_Engineering_Standards_and_Best_Practices_v1.0.md`](docs/intial/SwiftDrop_Engineering_Standards_and_Best_Practices_v1.0.md)
- **Work Division Agreement:** [`docs/intial/SwiftDrop_Team_Work_Division_v1.0.md`](docs/intial/SwiftDrop_Team_Work_Division_v1.0.md)
- **AI Agent Rulebook:** [`AGENTS.md`](AGENTS.md) · **UI Design Governance:** [`web/design.md`](web/design.md)

### Architecture & ADRs
- **Domain Boundaries & Ownership:** [`docs/architecture/domain-boundaries.md`](docs/architecture/domain-boundaries.md)
- **ADR Index:** [`docs/architecture/adr-index.md`](docs/architecture/adr-index.md) — [ADR-001 Traefik](docs/architecture/adr-001-traefik-ingress.md) · [ADR-002 Kubernetes](docs/architecture/adr-002-kubernetes-hosting.md) · [ADR-003 Auth](docs/architecture/adr-003-authentication-strategy.md) · [ADR-004 Failed Delivery](docs/architecture/adr-004-failed-delivery-semantics.md)
- **Database Schema & ER Design:** [`docs/architecture/database-schema.md`](docs/architecture/database-schema.md)
- **Key Sequence Diagrams:** [`docs/architecture/sequence-diagrams.md`](docs/architecture/sequence-diagrams.md)

### Contracts, Security & Operations
- **Contracts:** [API Conventions](docs/contracts/api-conventions.md) · [Event Contracts](docs/contracts/event-contracts.md) · [Pricing Rules](docs/contracts/pricing-rules.md) · [Webhook Security](docs/contracts/webhook-security.md) · [Swagger Guide](docs/contracts/swagger-guide.md)
- **Security:** [Threat Model & Security Notes (SEC-001..017)](docs/security/security-notes.md)
- **Operations:** [Environment Variables](docs/operations/environment-variables.md) · [Local Development](docs/operations/local-development.md) · [Deployment Guide](docs/operations/deployment-guide.md) · [Incident Runbook](docs/operations/runbook.md)
- **Quality:** [Master Test Strategy (AT-001..016)](docs/testing/test-strategy.md) · [Contribution Record](docs/project/contribution-record.md)

---

<div align="center">
  <sub>SwiftDrop Parcel Delivery &amp; Courier Management Platform • Enterprise DDD Modular Monolith</sub>
</div>
