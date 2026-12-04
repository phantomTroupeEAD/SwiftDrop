# Parcel Management Module (`internal/parcels`)

> **Domain:** Parcel Aggregate Root, Lifecycle State Machine, Booking & Location Resolution  
> **Primary Owner:** Member 2 — Parcel Management & Pricing  
> **Clean Architecture Boundary:** Modular Monolith Internal Module  
> **Status:** Complete & Wired | Booking, Idempotency, Lifecycle Service, Receipts, Paginated List, Pin Coordinates & Map-Link Resolver Active

---

## 1. Module Purpose & Responsibilities

The `parcels` module is the authoritative owner of the **Parcel Aggregate Root**. It governs the entire parcel lifecycle from initial booking and price-snapshot locking through dispatch, transit, delivery attempts, receipts, and terminal states.

### Key Responsibilities
- **Aggregate Root Encapsulation:** Guards all parcel invariants, dimension/weight bounds, optional pin coordinates (`Latitude`/`Longitude`), item descriptions (max 500 chars), and legal state transitions.
- **Atomic Booking & Quote Consumption:** Validates quote ownership, route/weight match, and 15-minute expiry (`current_time >= expires_at`), consumes the quote, and freezes immutable LKR-cent pricing snapshots.
- **Caller-Scoped Request Idempotency:** Deduplicates `POST /api/v1/parcels` via `idempotency_keys` (`PRIMARY KEY (key, caller_scope)`, 24h TTL, `pg_advisory_xact_lock`, SHA-256 request hash check, and `Idempotent-Replay: true`).
- **Authoritative 9-State Lifecycle Service (`ParcelLifecycleService`):** Single entry point for Member 3 (`dispatch`/`delivery`) to mutate parcel status within a shared `*sql.Tx`, with optimistic concurrency (`WHERE id = $ AND version = $`).
- **Unique Tracking Numbers:** Generates `SD-YYYYMMDD-XXXXXX` using cryptographic entropy and Crockford Base32 with bounded collision retry.
- **SSRF-Safe Map Link Resolver & Postal Centroids:** Resolves Google Maps / map links (`POST /api/v1/locations/resolve-map-link`) with strict host allow-lists, non-public IP blocking, and max 5 redirects; maps Sri Lankan postal codes via `postal_code_centroids`.
- **Stage-Gated Courier Phone Privacy:** Exposes assigned courier phone numbers in parcel detail only during active delivery (`ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`) and omits them once `DELIVERED` or terminal.

---

## 2. Canonical 9-State Parcel State Machine

```mermaid
stateDiagram-v2
    [*] --> CREATED: BookParcel / BookMerchantParcel
    CREATED --> ASSIGNED: Dispatcher assigns courier
    CREATED --> CANCELLED: Sender / Admin cancels
    ASSIGNED --> CREATED: Dispatcher unassigns before pickup
    ASSIGNED --> PICKED_UP: Courier collects parcel
    ASSIGNED --> OUT_FOR_DELIVERY: Direct courier departure from depot
    PICKED_UP --> IN_TRANSIT: Sorting hub / transit scan
    IN_TRANSIT --> OUT_FOR_DELIVERY: Final-mile courier run started
    OUT_FOR_DELIVERY --> DELIVERED: Proof of delivery recorded
    OUT_FOR_DELIVERY --> ATTEMPT_FAILED: Delivery attempt failed (attempts++)
    ATTEMPT_FAILED --> OUT_FOR_DELIVERY: Re-attempt scheduled (attempts < 3)
    ATTEMPT_FAILED --> RETURNED: Max attempts reached (attempts == 3)
    DELIVERED --> [*]
    RETURNED --> [*]
    CANCELLED --> [*]
```

---

## 3. Atomic Booking & Transactional Outbox Flow

```mermaid
sequenceDiagram
    autonumber
    actor Caller as Customer / Merchant / Admin
    participant HTTP as parcels/transport
    participant UC as BookParcelUseCase
    participant PG as PostgreSQL 16

    Caller->>HTTP: POST /api/v1/parcels (Idempotency-Key + quote_id)
    HTTP->>UC: Execute(cmd)
    UC->>PG: BEGIN TX + pg_advisory_xact_lock(key, scope)
    UC->>PG: Check idempotency_keys (replay or 409 hash mismatch)
    UC->>PG: Atomically consume pricing_quotes (not used & not expired)
    UC->>PG: INSERT parcels + INSERT parcel_status_history (CREATED)
    UC->>PG: INSERT outbox_events (parcel.booked.v1)
    UC->>PG: Save idempotency_keys response snapshot
    UC->>PG: COMMIT TX
    UC-->>HTTP: ParcelDTO (201 Created)
    HTTP-->>Caller: 201 Created { data: { ... } }
```

---

## 4. Business Invariants & Rules

1. **Exclusive Aggregate Root Authority:** No external module or raw SQL may update `parcels.status` directly; all transitions flow through `ParcelLifecycleService.Execute` / `ExecuteTx`.
2. **Delivery Failure Ceiling (ADR-004):** Up to 3 failed attempts permit rescheduling to `OUT_FOR_DELIVERY`; at `attempt_count == 3`, further delivery attempts fail with `ErrMaxDeliveryAttemptsExceeded` and only `RETURNED` is allowed.
3. **Optimistic Concurrency:** Every mutation checks `WHERE id = $4 AND version = $5` and returns `ErrConcurrencyConflict` (`409`) on concurrent modification.
4. **Immutable Audit Trail & Deletion Protection:** Every transition writes a `parcel_status_history` row (`ON DELETE RESTRICT`).
5. **Exact Monetary Units:** Prices are stored in integer minor units (`BIGINT`, LKR cents) and never retroactively altered.

---

## 5. Internal Layer Organization

```text
internal/parcels/
├── domain/                  # Parcel aggregate, Status enum, TrackingNumber, Address (with Lat/Lng), Dimensions, Money, ServiceLevel, domain errors
├── application/             # BookParcelUseCase, BookMerchantParcelUseCase, TransitionParcelStatusUseCase (ParcelLifecycleService), GetParcel/ListParcels/History/Receipt queries, DeliverySummary, PostalCentroid, IdempotencyStore, Outbox payloads
├── infrastructure/          # PostgresParcelRepository, PostgresStatusHistoryRepository, PostgresQuoteConsumer, PostgresIdempotencyRepository, DeliveryStatsReader, MerchantRepoAdapter
└── transport/               # HTTP handlers (/api/v1/parcels*, /api/v1/locations/resolve-map-link), DTOs, SSRF-safe map-link resolver, strict JSON decoding, Swagger annotations
```

---

## 6. Intra-Monolith Integration (`ParcelLifecycleService`)

Member 3 (`dispatch`/`delivery`) invokes parcel state changes inside its own PostgreSQL transaction via `ParcelLifecycleService.ExecuteTx(ctx, tx, TransitionParcelStatusCommand{...})`, guaranteeing that courier assignment/delivery proof records, parcel status updates, `parcel_status_history`, and `outbox_events` commit atomically.

---

## 7. Data Ownership & Events Emitted

- **Owned Tables:** `parcels`, `parcel_status_history`, `idempotency_keys`, `postal_code_centroids`
- **Migrations (`core-api/migrations/`):**
  - `20261110000002_create_parcel_tables.{up,down}.sql`
  - `20261110000003_create_idempotency_keys.{up,down}.sql`
  - `20261113000001_add_parcel_item_details.{up,down}.sql`
  - `20261201000001_create_postal_code_centroids.{up,down}.sql`
- **Outbox Events (`schema_version: "1.0.0"`):** `parcel.booked.v1`, `parcel.assigned.v1`, `parcel.picked_up.v1`, `parcel.in_transit.v1`, `parcel.out_for_delivery.v1`, `parcel.delivered.v1`, `parcel.delivery_failed.v1`, `parcel.returned.v1`, `parcel.cancelled.v1`.

---

## 8. API Reference & Implementation Status

- Full endpoint contracts, error mappings, and JSON schemas: **[`API.md`](API.md)**.
- **Implementation Status:** Booking, merchant booking, idempotency, lifecycle transitions, paginated listing with status/zone filters, detail with stage-gated courier phone, history, official receipts, delivery stats reader, postal centroids, and SSRF-safe map-link resolver are all wired and covered by unit, integration, and E2E tests.
