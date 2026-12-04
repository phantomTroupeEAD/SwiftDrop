# Pricing Module (`internal/pricing`)

> **Domain:** Deterministic Fee Estimation, Geographic Tariffs & Volumetric Weight  
> **Primary Owner:** Member 2 — Parcel Management & Pricing  
> **Clean Architecture Boundary:** Modular Monolith Internal Module  
> **Status:** Complete & Wired | Quote Generation (`POST /api/v1/pricing/quotes`) & Admin Tariff Listing (`GET /api/v1/admin/pricing-rules`) Active Across All 25 Sri Lankan District Zones

---

## 1. Module Purpose & Responsibilities

The `pricing` module is the authoritative server-side fee calculation engine for SwiftDrop. It evaluates geographic zone-to-zone tariffs, computes volumetric vs. actual chargeable weight, applies service-level multipliers using exact integer arithmetic (LKR cents), and persists immutable single-use quotes in `pricing_quotes` with a 15-minute validity window.

### Key Pricing Formula (Option A Geographic Tariff Model)
1. **Volumetric Weight:** $\text{VolumetricWeight (kg)} = \frac{L \times W \times H\ (\text{cm})}{5000}$
2. **Chargeable Weight:** $\text{ChargeableWeight} = \max(\text{ActualWeight}, \text{VolumetricWeight})$, capped at **30.00 kg**.
3. **Geographic Base + Extra Weight:** Base fee covers the first 1.0 kg; extra weight $\max(0, \text{ChargeableWeight} - 1)$ is billed at `per_kg_rate_cents`.
4. **Service Level Multipliers:**
   - `STANDARD`: `1.0x` (ratio 1/1)
   - `EXPRESS`: `1.5x` (ratio 3/2)
   - `SAME_DAY`: `2.0x` (ratio 2/1)
   - $\text{FinalFee} = (\text{BaseFee} + \text{ExtraWeightFee}) \times \text{Multiplier}$ (half-up rounding to nearest LKR cent).

---

## 2. Quote Generation & Booking Consumption Flow

```mermaid
flowchart LR
    Req["POST /api/v1/pricing/quotes<br/>(Origin/Dest Zone, Weight, L×W×H, ServiceLevel)"] --> Auth["JWT & Role/Merchant<br/>Ownership Validation"]
    Auth --> Lookup["Lookup Active Tariff<br/>(pricing_rules by Zone Pair)"]
    Lookup --> Calc["Domain Calculator<br/>(Exact int64 LKR Cents)"]
    Calc --> Persist["Insert-Only Save<br/>(pricing_quotes, expires_at = now + 15m)"]
    Persist --> Resp["201 Created<br/>(quote_id, fee_cents, expires_at)"]
    Resp -.->|Consumed atomically in BookParcelUseCase| Parcel["internal/parcels<br/>(UPDATE pricing_quotes SET used_at = now)"]
```

---

## 3. Business Invariants & Rules

1. **Backend Fee Authority:** Clients never calculate or supply authoritative prices; unknown JSON fields are strictly rejected (`DisallowUnknownFields`).
2. **Zero Floating-Point Money:** All monetary calculations use exact `int64` minor units (`BIGINT` LKR cents).
3. **Canonical Zone Identifiers:** Origin and destination zones must match `^ZONE_[A-Z0-9_]{2,27}$` (`domain.ValidateZoneID`).
4. **Strict Quote Ownership:** Quotes bind `requester_id` (and `merchant_id` for verified `APPROVED` merchants) derived exclusively from the authenticated JWT principal.
5. **Insert-Only & Single-Use Consumption:** `QuoteRepository.Save` performs strict `INSERT` (`ErrDuplicateQuote` on conflict). Booking consumes quotes atomically via `WHERE id = $1 AND used_at IS NULL AND expires_at > $2`.
6. **Safe Failure:** Missing tariffs return controlled `ErrTariffNotFound` (`404`/`422`); fees are never fabricated.

---

## 4. Internal Layer Organization

```text
internal/pricing/
├── domain/                  # Money VO (LKR cents), Tariff entity, ServiceLevel VO, Quote aggregate, Calculator, domain errors
├── application/             # GenerateQuoteUseCase, ListPricingRulesUseCase, SystemClock, Repository & MerchantReader ports
├── infrastructure/          # PostgresTariffRepository, PostgresQuoteRepository, MerchantRepoAdapter, UUIDv7QuoteIDGenerator
└── transport/               # HTTP handlers (POST /api/v1/pricing/quotes, GET /api/v1/admin/pricing-rules), DTOs, Swagger annotations
```

---

## 5. Data Ownership, Migrations & Events

- **Owned Tables:** `pricing_rules` (composite PK `(id, version)`), `pricing_quotes`
- **Migrations (`core-api/migrations/`):**
  - `20261110000001_create_pricing_tables.{up,down}.sql`
  - `20261118000001_seed_canonical_zones_and_pricing.{up,down}.sql`
  - `20261122000100_seed_sri_lanka_district_zones.{up,down}.sql`
  - `20261202000001_enable_sri_lanka_zones_and_pricing.{up,down}.sql`
- **Event Interactions:** Pure synchronous domain/read-write module; emits no outbox events directly (booking consumes quotes and emits `parcel.booked.v1`).

---

## 6. Authoritative Architecture Diagrams & API Reference

- Full endpoint contracts & JSON examples: **[`API.md`](API.md)**.
- **UML / ERD Artifacts:**
  - [Parcel & Pricing Use Case](../../../docs/drafts/member-02-parcels-pricing/diagrams/01-parcel-pricing-use-case.png)
  - [Fee Estimation Activity](../../../docs/drafts/member-02-parcels-pricing/diagrams/02-delivery-fee-estimation-activity.png)
  - [Fee Estimation Sequence](../../../docs/drafts/member-02-parcels-pricing/diagrams/03-delivery-fee-estimation-sequence.png)
  - [Component Architecture](../../../docs/drafts/member-02-parcels-pricing/diagrams/07-parcel-pricing-component.png)
  - [Pricing & Parcel ERD](../../../docs/drafts/member-02-parcels-pricing/diagrams/08-parcel-pricing-erd.png)
- **Implementation Status:** Fully wired in `cmd/api/wiring_member02.go` with unit, integration, and E2E coverage across all 25 Sri Lankan district zones.
