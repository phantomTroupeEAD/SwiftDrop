# SwiftDrop Core API Database Migrations (`core-api/migrations`)

> **Authority:** Canonical PostgreSQL 16 Schema & Seed Migrations  
> **Maintainers:** Domain Owners (Members 1–8) & DevOps Database Coordinator (Member 9)  
> **Schema Reference:** [`docs/architecture/database-schema.md`](../../docs/architecture/database-schema.md)

---

## 1. Overview & Migration Lifecycle

All PostgreSQL schema changes for the SwiftDrop Modular Monolith live in `core-api/migrations/` as sequential, reversible `.up.sql` / `.down.sql` pairs embedded directly into the Go binary via `//go:embed *.sql`.

```mermaid
flowchart LR
    Embed["//go:embed *.sql<br/>(26 Up/Down Pairs)"] --> Runner["migrator.go<br/>RunMigrations / RollbackMigrations"]
    Runner --> Guard["sql_guard_test.go<br/>(Forbids BEGIN/COMMIT/CONCURRENTLY)"]
    Runner --> PG[("PostgreSQL 16<br/>schema_migrations ledger")]
    PG --> LiveTest["migrations_test.go<br/>(Live Up → Down → Up Verification)"]
```

### Naming & Safety Rules (Enforced by `sql_guard_test.go`)
- Every migration uses a 14-digit UTC timestamp prefix (`YYYYMMDDHHMMSS_name.{up,down}.sql`).
- **Prohibited inside SQL files:** `BEGIN;`, `COMMIT;` (the migrator wraps each file atomically), and `CONCURRENTLY` (disallowed inside transaction blocks).
- Monetary values strictly use exact integer minor units (`BIGINT` LKR cents)—never floating-point types.

---

## 2. In-Process Migrator (`migrator.go`)

- **`RunMigrations(ctx, db)`:** Applies all pending `.up.sql` files in ascending numerical order and records each version in `schema_migrations`. Invoked automatically by `core-api-migrate` in Docker/K8s and on `cmd/api` startup.
- **`RollbackMigrations(ctx, db)`:** Reverses applied migrations in descending order using `.down.sql` files, respecting foreign-key dependencies.
- **`ResetMigrations(ctx, db)`:** Executes full rollback followed by re-application for clean test resets.

---

## 3. Complete Migration Catalog (26 Pairs)

| Version | Migration Name | Owner | Primary Tables / Objects |
| :--- | :--- | :---: | :--- |
| `20261021000001` | `create_identity_tables` | M1 | `users`, `refresh_tokens`, `oauth_identities` |
| `20261021000002` | `seed_mock_users` | M1 | Seeds 5 local role demo accounts (`ADMIN`, `DISPATCHER`, `COURIER`, `MERCHANT`, `CUSTOMER`) |
| `20261101000050` | `create_outbox_events` | M8 | `outbox_events` (partial indexes on `PENDING` / `PUBLISHED`) |
| `20261101000100` | `create_merchants` | M4 | `merchants` (tenant profiles, approval status, optimistic version) |
| `20261101000200` | `create_merchant_api_credentials` | M4 | `merchant_api_credentials` (`sd_live_` prefix, HMAC-SHA256 hash, scopes) |
| `20261101000300` | `create_webhook_endpoints` | M4 | `webhook_endpoints` (SSRF-validated URLs, AES-256-GCM encrypted secrets) |
| `20261101000400` | `create_merchant_webhook_targets_view` | M4 / M8 | `merchant_webhook_targets` read-optimized view for Event Worker |
| `20261101000500` | `create_worker_dedup_and_webhooks` | M8 | `processed_events`, `notification_deliveries`, `webhook_deliveries`, `webhook_delivery_attempts` |
| `20261109000001` | `create_audit_logs` | M1 / M7 | `audit_logs` baseline table |
| `20261109000100` | `admin_create_delivery_zones` | M7 | `delivery_zones`, `zone_postal_codes`, `system_settings` |
| `20261109000200` | `admin_create_audit_logs` | M7 | Append-only `audit_logs` trigger (`SEC-015`) & role privilege hardening |
| `20261110000001` | `create_pricing_tables` | M2 | `pricing_rules` (Option A geographic tariffs), `pricing_quotes` (15m TTL) |
| `20261110000002` | `create_parcel_tables` | M2 | `parcels`, `parcel_status_history` (`ON DELETE RESTRICT`) |
| `20261110000003` | `create_idempotency_keys` | M2 | `idempotency_keys` (`PRIMARY KEY (key, caller_scope)`, 24h TTL) |
| `20261110000004` | `create_couriers` | M3 | `couriers` (1:1 user binding, vehicle type, max capacity, shift status) |
| `20261110000005` | `create_dispatch_and_delivery` | M3 | `courier_assignments` (`idx_assignments_parcel_single_active`), `delivery_attempts` (ADR-004) |
| `20261112000001` | `create_email_otps` | M1 | `email_otps` (6-digit registration & password-reset OTPs) |
| `20261112000100` | `admin_add_parcel_settings` | M7 | Adds `DECIMAL` setting type; seeds `parcels.max_weight_kg` & `parcels.max_cod_cents` |
| `20261113000001` | `add_parcel_item_details` | M2 | Adds `item_description` & `special_instructions` to `parcels` |
| `20261115000001` | `grant_app_delete_otps_and_zone_codes` | M9 | Grants least-privilege delete on `email_otps` and `zone_postal_codes` to `swiftdrop_app` |
| `20261117000001` | `seed_canonical_merchant` | M4 | Aligns canonical local merchant tenant UUID (`018f4a7c-1004-7000-9000-000000000004`) |
| `20261118000001` | `seed_canonical_zones_and_pricing` | M2 / M7 | Seeds baseline Sri Lankan delivery zones & active pricing tariffs |
| `20261120000001` | `create_user_notifications` | M8 / M6 | `user_notifications` (inbox feed, unread index, tenant index) |
| `20261122000100` | `seed_sri_lanka_district_zones` | M7 | Seeds all 25 Sri Lankan district zones and 1,833 postal code prefixes |
| `20261126000001` | `courier_employee_code_seq` | M3 | Sequence for auto-generated courier employee codes during onboarding |
| `20261127000001` | `users_soft_delete` | M1 | Adds `deleted_at` soft-delete support & partial indexes on `users` |
| `20261201000001` | `create_postal_code_centroids` | M2 / M3 | `postal_code_centroids` (fallback lat/lng coordinates for Sri Lankan postal codes) |
| `20261202000001` | `enable_sri_lanka_zones_and_pricing` | M2 / M7 | Enables all 25 Sri Lankan district zones and seeds full inter-zone pricing matrix |

---

## 4. Verification

```bash
# Unit & SQL guard checks (no DB required)
go -C core-api test -v ./migrations/...

# Live PostgreSQL Up -> Down -> Up reversibility test
INTEGRATION=1 TEST_DATABASE_URL="postgres://swiftdrop:swiftdrop_dev_password@localhost:5433/swiftdrop_db?sslmode=disable" \
  go -C core-api test -v -count=1 ./migrations/...
```

### `20261206000001_grant_worker_user_notifications`
- **Direction:** `20261206000001_grant_worker_user_notifications.up.sql` / `.down.sql`
- **Why:** the event worker (`swiftdrop_worker`) inserts rows into `user_notifications` (in-app handler), but the table migration only granted `swiftdrop_app`. On Kubernetes the insert failed with `permission denied`, so no in-app notification was stored.
- **Change:** `GRANT SELECT, INSERT, UPDATE ON user_notifications TO swiftdrop_worker`, guarded by a `pg_roles` check so local databases without the role still migrate. Down revokes the same.
