# Tracking API Service (`services/tracking`)

> **Service:** Read-Optimized Tracking API & Real-Time SSE Streams  
> **Primary Owner:** Member 5 — Tracking API & Real-Time Updates  
> **Deployment Mode:** Independent Deployable Go Service (Port `:8081`)  
> **API Reference:** [`API.md`](API.md)

---

## 1. Service Overview & Responsibilities

The `tracking` service is a standalone, horizontally scalable read-optimized projection service designed to serve high-volume public tracking lookups and persistent Server-Sent Events (SSE) streams without imposing read locks on the transactional Core API.

### Key Responsibilities
- **Public Tracking Lookup (`GET /api/v1/tracking/public/{tracking_number}`):** Unauthenticated milestone lookup by Crockford Base32 tracking number (`SD-YYYYMMDD-XXXXXX`) with strict `SEC-009` PII masking.
- **Authenticated Tracking Lookup (`GET /api/v1/tracking/{tracking_number}`):** HS256 JWT verification with customer/merchant ownership enforcement.
- **Real-Time Parcel SSE Stream (`GET /api/v1/tracking/public/{tracking_number}/stream`):** Live milestone push stream with 15s keepalive heartbeats, `X-Accel-Buffering: no`, and deterministic replay.
- **Authenticated In-App Notification SSE Stream (`GET /api/v1/notifications/stream`):** Per-user real-time notification push and unread counter hydration from `user_notifications`.
- **Cross-Pod Event Fan-Out:** Consumes `q.tracking.updates` from RabbitMQ, correlates `status_history_id` (with PostgreSQL fallback resolution), deduplicates events, and fans out across replicas via Redis 7 Pub/Sub (`tracking:updates`).
- **Truthful Health Probes:** `/health/live` and `/health/ready`.

---

## 2. Real-Time Projection & SSE Fan-Out Architecture

```mermaid
flowchart LR
    MQ[["RabbitMQ<br/>q.tracking.updates"]] --> Consumer["Tracking Consumer<br/>(Idempotent Deduplicator)"]
    Consumer -->|Fallback Resolve| PG[("PostgreSQL 16<br/>parcels · parcel_status_history<br/>user_notifications")]
    Consumer -->|PUBLISH tracking:updates| Redis[("Redis 7 Pub/Sub<br/>Cross-Pod Fan-Out")]
    Redis --> Hub["Tracking & User<br/>SSE Event Hubs<br/>(Bounded Buffers · 15s Ping)"]
    PG -->|Read-Only Queries| REST["REST Handlers<br/>(/tracking/public · /tracking/{id})"]
    Hub -->|SSE text/event-stream<br/>X-Accel-Buffering: no| Client["Browser EventSource<br/>(Public Track & Notification Bell)"]
    REST --> Client
```

---

## 3. Invariants & Security Rules

1. **Strictly Read-Only Projection:** Never mutates `parcels` or `parcel_status_history` state.
2. **Strict Privacy Masking (`SEC-009`):** Public tracking endpoints NEVER return recipient street addresses, phone numbers, sender PII, proof photos, or private courier notes.
3. **SSE Connection Hygiene:** Emits `:keepalive\n\n` every 15 seconds and sets `X-Accel-Buffering: no` so Traefik/Nginx never buffer frames.
4. **Truthful Dependency Signaling:** Returns HTTP `503 DEPENDENCY_UNAVAILABLE` if the event broker is unconfigured rather than serving silent/dead streams.
5. **Bounded Backpressure:** Per-client subscriber channels are bounded with non-blocking drops for stalled consumers to prevent OOM under fan-out spikes.

---

## 4. Local Development & Testing

```bash
# Start dependencies (Postgres, RabbitMQ, Redis)
docker compose -f deploy/docker-compose.yml up -d postgres rabbitmq redis

# Run Tracking API (:8081)
cd services/tracking
export DATABASE_URL="postgres://swiftdrop:swiftdrop_dev_password@localhost:5433/swiftdrop_db?sslmode=disable"
export RABBITMQ_URL="amqp://swiftdrop:swiftdrop_dev@localhost:5672/"
export REDIS_URL="redis://localhost:6379/0"
go run ./cmd/tracking

# Run unit tests
go test -v -count=1 ./...
```

---

## 5. Changelog & Implementation Status

| Date | Phase | Change Summary | Owner |
| :--- | :--- | :--- | :--- |
| 2026-10-21 | Baseline | Initial service architecture baseline created | Architecture Setup |
| 2026-11-10 | Phases 1–4 | Standalone Go Tracking API, SEC-009 public REST, HS256 authenticated REST, SSE streaming with keepalive & backpressure | Member 5 |
| 2026-11-10 | Phase 5 | Production RabbitMQ consumer (`q.tracking.updates`), Redis Pub/Sub (`tracking:updates`), `status_history_id` correlation & deduplication | Member 5 |
| 2026-11-20 | Notifications | Authenticated SSE notification stream (`/api/v1/notifications/stream`), `UserEventHub`, unread hydration from `user_notifications` | Member 5 |
| 2026-11-20 | Phase 6 | PostgreSQL fallback resolution (`ResolveParcelStatusEvent`) in RabbitMQ consumer for live browser SSE tracking | Member 5 & Member 10 |
