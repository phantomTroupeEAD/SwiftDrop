# Cross-Module Integration, Contract & Acceptance Test Harness (`core-api/tests`)

> **Owner:** Member 8 (Harness Setup) & Member 10 (Acceptance Coordination) — Shared by Members 1–10  
> **Status:** Complete & Active in CI (`Go Quality & Architecture Verification`)

---

## 1. Overview & Schema Isolation Architecture

This package hosts cross-module integration, concurrency, OpenAPI contract smoke, and acceptance tests (`AT-001` through `AT-013`) against real PostgreSQL schemas with full migration execution and `-race` detection.

```mermaid
flowchart LR
    Test["go test ./tests/..."] --> Env["SetupTestDB(t)<br/>(testenv.go)"]
    Env --> Schema["CREATE SCHEMA itest_<ts>"]
    Schema --> Migrate["migrations.RunMigrations<br/>(All 26 SQL Pairs)"]
    Migrate --> Auth["test_auth_helpers.go<br/>(Real JWTs for All 6 Roles)"]
    Auth --> Suite["Acceptance / Concurrency /<br/>OpenAPI Contract Assertions"]
    Suite --> Cleanup["t.Cleanup: DROP SCHEMA CASCADE"]
```

- **Zero-Contention Isolation:** Every integration test allocates an ephemeral schema (`itest_<timestamp>`), applies all canonical migrations, and tears it down automatically.
- **Opt-In DB Execution:** Database integration tests activate when `INTEGRATION=1` is set; pure contract and smoke tests run unconditionally in `go test ./...`.

---

## 2. Test Suite Inventory

| Test File | Traceability | Verification Scope |
| :--- | :---: | :--- |
| `at_001_full_lifecycle_test.go` | **AT-001** | Full parcel lifecycle (`CREATED` → `ASSIGNED` → `OUT_FOR_DELIVERY` → `DELIVERED`), tariff quote, POD, and `parcel.delivered.v1` outbox commit. |
| `at_002_validation_rejection_test.go` | **AT-002** | Rejects invalid weights, missing contacts/streets, and malformed zone IDs with zero partial writes. |
| `at_004_tenant_idor_test.go` | **AT-004** | Cross-tenant IDOR isolation (`403` across merchants, `401` unauthenticated). |
| `at_005_public_tracking_masking_test.go` | **AT-005 / SEC-009** | Public tracking returns sanitized milestones only—never phone numbers, street addresses, or private notes. |
| `at_006_courier_idor_test.go` | **AT-006** | Only the assigned courier may execute `start-run`, `proof-photo`, `complete`, or `failed` (`403 COURIER_NOT_ASSIGNED` otherwise). |
| `adr_004_delivery_ceiling_test.go` | **AT-007 / ADR-004** | Attempts 1–2 → `ATTEMPT_FAILED`; attempt 3 or `REFUSED_BY_RECIPIENT` → terminal `RETURNED`; 4th attempt rejected. |
| `at_010_consumer_idempotency_test.go` | **AT-010** | Duplicate RabbitMQ deliveries with identical `event_id` are deduplicated safely with zero duplicate side-effects. |
| `at_011_merchant_isolation_test.go` | **AT-011** | `PENDING` lockout, `APPROVED` activation, and immediate `SUSPENDED` credential revocation. |
| `at_012_webhook_retry_chaos_test.go` | **AT-012** | HMAC-SHA256 signing (`t=...,v1=...`), tamper rejection, exponential retry backoff, and DLQ escalation. |
| `at_013_assignment_concurrency_test.go` | **AT-013** | 10-goroutine assignment race serialized by `FOR UPDATE` + `idx_assignments_parcel_single_active` (1× `201`, 9× `409`). |
| `delivery_atomicity_test.go` | **Atomicity** | Proves downstream outbox/DB errors roll back parcel status, attempts, and assignments atomically. |
| `dispatch_delivery_edge_cases_test.go` | **Edge Cases** | Boundary value & error path verification across dispatch and delivery flows. |
| `events_integration_test.go` | **Events** | Outbox writer, Ops monitoring endpoints, and retry flows against PostgreSQL. |
| `merchants_integration_test.go` | **Merchants** | End-to-end onboarding, API key issuance, webhook encryption, and B2B order creation. |
| `notifications_integration_test.go` | **Notifications** | Keyset cursor pagination, unread counts, user isolation, and `role:DISPATCHER` broadcast triage. |
| `parcel_idempotency_integration_test.go` | **Idempotency** | 24-hour `Idempotency-Key` replay, payload hash conflict (`409`), and advisory-lock concurrency. |
| `openapi_contract_test.go` | **OpenAPI Contract** | Verifies every route documented in `core-api/docs/swagger.json` is mounted on the Core API router (no undocumented 404s). |
| `smoke_test.go` | **Smoke** | Baseline health and container bootstrap verification. |
| `migrations/member_03_migration_test.go` | **Migrations** | Verifies Member 3 courier, assignment, and delivery attempt schema constraints. |

---

## 3. Running Tests Locally

```bash
# Fast unit, smoke & OpenAPI contract tests (no database required)
go -C core-api test -v -count=1 ./tests/...

# Full PostgreSQL integration & acceptance suite
docker compose -f deploy/docker-compose.yml up -d postgres
INTEGRATION=1 TEST_DATABASE_URL="postgres://swiftdrop:swiftdrop_dev_password@localhost:5433/swiftdrop_db?sslmode=disable" \
  go -C core-api test -v -count=1 ./tests/...
```
