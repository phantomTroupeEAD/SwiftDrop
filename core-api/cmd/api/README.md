# SwiftDrop Core API — Application Entrypoint & Startup Wiring

> **Package:** `cmd/api` (`main`)  
> **Role:** Application Bootstrap, Dependency Injection Container, Middleware Pipeline & Route Wiring  
> **Status:** Production-Ready | All 10 Bounded Contexts Wired

---

## 1. Overview

`cmd/api` is the authoritative entrypoint for the SwiftDrop Go Modular Monolith (`:8080`). It initializes shared infrastructure drivers (PostgreSQL pool, Argon2id/bcrypt password hasher, JWT token provider, MinIO/local proof storage, SMTP/dev email sender), executes sequential embedded SQL migrations, wires every bounded context (`identity`, `parcels`, `pricing`, `dispatch`, `delivery`, `merchants`, `admin`, `notifications`, `events`), wraps the root `http.ServeMux` in global middleware, and manages graceful `SIGTERM`/`SIGINT` shutdown.

---

## 2. File Organization

```text
core-api/cmd/api/
├── main.go                           # Process entrypoint, HTTP server lifecycle, 20s graceful shutdown
├── wiring.go                         # BuildAppContainer: DB pool, auto-migrations, fallback mocks, health probes
├── wiring_security.go                # Identity, Google OIDC, OTP, JWT/refresh & RBAC middleware wiring
├── wiring_member02.go                # Pricing quotes/rules, Parcels booking/lifecycle/receipts & map-link resolver
├── wiring_dispatch_delivery.go       # Dispatch board, courier profiles/shifts, delivery runs & POD storage
├── wiring_merchants.go               # Merchant onboarding, API key issuance & webhook configuration
├── wiring_admin.go                   # Admin zones, parcel settings, delivery reports & audit logs
├── wiring_notifications.go           # In-app user notifications feed & unread counters
├── wiring_events.go                  # Global middleware chain, events routes & Swagger UI (/swagger/)
└── wiring*_test.go                   # Comprehensive wiring, security & health probe unit tests
```

---

## 3. Dependency Injection & Request Pipeline

```mermaid
flowchart TD
    Config["Environment Config (platform/config)"] --> DB["*sql.DB PostgreSQL Pool (platform/db)"]
    DB --> Migrations["Sequential SQL Migrations (migrations.Run)"]
    DB --> Repos["Bounded-Context Infrastructure Repositories"]
    Security["JWT TokenProvider + SecurityMiddleware"] --> Handlers["Bounded-Context HTTP Handlers"]
    Repos --> UCs["Application Use Cases & Services"]
    UCs --> Handlers
    Handlers --> Mux["Root http.ServeMux"]
    Mux --> GlobalMW["Global Middleware Chain<br/>(RequestID → Recover → AccessLog → BodyLimit)"]
    GlobalMW --> HTTPServer["http.Server (:8080, 20s SIGTERM Drain)"]
```

---

## 4. Module Registration Contract

Every database-backed bounded context adheres to a uniform registration pattern:
- Each module exposes an isolated `register<Domain>Module(mux, db, ...)` function in `wiring_<domain>.go`.
- Registration functions validate required dependencies and return explicit errors (zero `panic` or `log.Fatal` inside helpers).
- `BuildAppContainer()` in `wiring.go` guards DB-backed modules with `if dbConn != nil`:
  - **`APP_ENV=local`:** Logs an informational `[NOTICE]` and boots with in-memory demo accounts when PostgreSQL is offline.
  - **`APP_ENV=production`:** Fails fast via `log.Fatalf` so degraded pods never pass readiness probes.

---

## 5. Mounted Route Groups

| Route Prefix | Bounded Context | Protection | Reference |
| :--- | :--- | :--- | :--- |
| `/health/live`, `/health/ready`, `/api/v1/health` | Platform / System | Public | K8s liveness & DB readiness probes |
| `/swagger/*` | Events / OpenAPI | Public / Env-gated | Embedded Swagger UI & `swagger.json` |
| `/api/v1/auth/*`, `/api/v1/admin/users*` | Identity | Public / Bearer JWT / `ADMIN` | [`internal/identity/API.md`](../../internal/identity/API.md) |
| `/api/v1/pricing/*`, `/api/v1/admin/pricing-rules*` | Pricing | Bearer JWT (`CUSTOMER`, `MERCHANT`, `ADMIN`) | [`internal/pricing/API.md`](../../internal/pricing/API.md) |
| `/api/v1/parcels*`, `/api/v1/locations/resolve-map-link` | Parcels | Bearer JWT / Merchant `X-API-Key` | [`internal/parcels/API.md`](../../internal/parcels/API.md) |
| `/api/v1/dispatch/*`, `/api/v1/couriers/*`, `/api/v1/courier/*` | Dispatch | Bearer JWT (`DISPATCHER`, `COURIER`, `ADMIN`) | [`internal/dispatch/API.md`](../../internal/dispatch/API.md) |
| `/api/v1/deliveries/*` | Delivery | Bearer JWT (`COURIER`, `DISPATCHER`, `ADMIN`) | [`internal/delivery/API.md`](../../internal/delivery/API.md) |
| `/api/v1/merchants/*` | Merchants | Bearer JWT (`MERCHANT`, `ADMIN`) / `X-API-Key` | [`internal/merchants/API.md`](../../internal/merchants/API.md) |
| `/api/v1/admin/*` | Admin | Bearer JWT (`ADMIN`, `DISPATCHER` read-only subset) | [`internal/admin/API.md`](../../internal/admin/API.md) |
| `/api/v1/notifications*` | Notifications | Bearer JWT (self-scoped) | [`internal/notifications/API.md`](../../internal/notifications/API.md) |

---

## 6. Swagger / OpenAPI Synchronization

Regenerate and sync the unified OpenAPI 2.0 specification whenever any HTTP handler changes:

```bash
# From repository root:
make swagger

# Direct equivalent (pinned to CI version v1.16.3):
cd core-api && go run github.com/swaggo/swag/cmd/swag@v1.16.3 init -g cmd/api/main.go -o docs --ot json,yaml --parseDependency --parseInternal
cp core-api/docs/swagger.json core-api/internal/events/swagger/swagger.json
```

The embedded specification serves interactive Swagger UI at `http://localhost:8080/swagger/`.
