# Identity, Access & Security Module (`internal/identity`)

> **Domain:** Authentication, Authorization, User Accounts, Google OIDC, OTP & RBAC  
> **Primary Owner:** Member 1 — Identity, Access & Security  
> **Clean Architecture Boundary:** Modular Monolith Internal Module  
> **Status:** Complete | JWT + Refresh Rotation, Google OIDC, Email OTP, Admin User RBAC & Soft-Delete Active

---

## 1. Module Purpose & Responsibilities

The `identity` module is the authoritative authentication and authorization boundary for SwiftDrop. It governs user accounts, credential verification, Google OIDC sign-in, email OTP registration/password-reset workflows, JWT & refresh-session lifecycles, RBAC middleware, and tenant isolation primitives.

### Key Capabilities
- **Email/Password Authentication:** Argon2id/bcrypt password hashing, short-lived Bearer JWT issuance (`sub`, `email`, `role`, `tenant_id`, `exp`), and HttpOnly refresh-token cookie rotation (`swiftdrop_refresh_token`).
- **3-Step OTP Customer Registration & Password Reset:** Send 6-digit email OTP (`send-otp`), pre-verify (`verify-otp`, preserving the code across 3-attempt quota), and consume on account creation or password reset.
- **Google OIDC Federation:** Verifies Google ID tokens via `google_oidc_client.go`, links `oauth_identities`, and issues first-party SwiftDrop JWT/refresh sessions.
- **Admin User Lifecycle Management:** Paginated user listing, search, role updates, account status toggling, and soft-delete (`deleted_at`) via `admin_handlers.go` with immutable audit logging (`postgres_audit_writer.go`).
- **Reusable Security Middleware:** `SecurityMiddleware.Authenticate`, `RequireRole(...)`, and `RequireTenant()` protecting every bounded context in `core-api`.

---

## 2. Authentication & Token Lifecycle Flow

```mermaid
sequenceDiagram
    autonumber
    actor Client as Web SPA / Mobile PWA
    participant Handler as identity/transport
    participant Service as identity/application (AuthService)
    participant OIDC as Google OIDC / Email OTP
    participant PG as PostgreSQL (users, refresh_tokens, oauth_identities)

    Client->>Handler: POST /api/v1/auth/login (or /google, /register)
    Handler->>Service: Validate credentials / verify ID token or OTP
    opt Google OIDC or OTP Flow
        Service->>OIDC: Verify Google ID token or Email OTP
    end
    Service->>PG: Load/create user (reject deleted or suspended)
    Service->>PG: Persist hashed refresh session (UUID)
    Service-->>Handler: Access JWT + HttpOnly Refresh Cookie
    Handler-->>Client: 200 OK { data: { access_token, user } }

    Client->>Handler: Protected API Call (Authorization: Bearer <JWT>)
    Handler->>Handler: SecurityMiddleware.Authenticate + RequireRole + RequireTenant
```

---

## 3. Business Invariants & Security Rules

1. **UUID Primary Keys:** `users.id`, `refresh_tokens.id`, and `oauth_identities.id` are strictly UUIDs.
2. **Soft-Delete Enforcement:** Soft-deleted users (`deleted_at IS NOT NULL`) cannot authenticate, refresh sessions, or be mutated as active accounts.
3. **OTP Attempt Ceiling:** Each 6-digit email OTP enforces expiry and a maximum of 3 failed verification attempts before invalidation.
4. **Zero-Trust RBAC & Tenant Isolation:** Roles and `tenant_id` are always extracted from verified server-side JWT claims—never trusted from request bodies or headers.
5. **Sanitized Logging:** Passwords, raw JWTs, refresh tokens, and OTP codes are never written to production logs.

---

## 4. Internal Layer Organization

```text
internal/identity/
├── domain/                  # User, Role, Email, Password, Session, OAuth entities & domain errors (zero external imports)
├── application/             # AuthService, UserService, Commands, SeedAccounts, Repository & Provider ports
├── infrastructure/          # Postgres repos (user, token, oauth, otp, audit), JWTTokenProvider, PasswordHasher, GoogleOIDCClient, SMTP & Dev email senders, in-memory fallbacks
└── transport/               # auth_handlers, admin_handlers, SecurityMiddleware (Authenticate, RequireRole, RequireTenant), DTOs & routes
```

---

## 5. Middleware Integration Guide (For Other Modules)

```go
// 1. Require authenticated Bearer JWT
mux.Handle("GET /api/v1/parcels", security.Authenticate(parcelHandler))

// 2. Restrict by Role
mux.Handle("POST /api/v1/admin/zones", security.Authenticate(
    transport.RequireRole(domain.RoleAdmin)(createZoneHandler),
))

// 3. Enforce Merchant Multi-Tenancy
mux.Handle("POST /api/v1/merchants/orders", security.Authenticate(
    transport.RequireRole(domain.RoleMerchant)(
        transport.RequireTenant()(createBulkOrdersHandler),
    ),
))

// 4. Read authenticated principal inside handlers
userID := transport.GetUserID(r.Context())
role := transport.GetUserRole(r.Context())
tenantID := transport.GetTenantID(r.Context())
```

---

## 6. Seeded Local Demo Accounts

| Role | Email | Password | Display Name |
| :--- | :--- | :--- | :--- |
| **`ADMIN`** | `admin@swiftdrop.local` | `AdminPassword123!` | System Administrator |
| **`DISPATCHER`** | `dispatcher@swiftdrop.local` | `Dispatcher123!` | Central Dispatcher |
| **`COURIER`** | `courier@swiftdrop.local` | `CourierPassword123!` | Kamal Perera |
| **`MERCHANT`** | `merchant@vendor.com` | `Merchant123!` | Colombo Tech Stores |
| **`CUSTOMER`** | `customer@swiftdrop.local` | `CustomerPassword123!` | Nimal Fernando |

**Production (`APP_ENV=production`).** These published passwords are never usable. On every start
`SecureSeedAccounts` keeps only the admin: it is renamed to `admin@swiftdrop.work` and, while still on its
published password, rotated to `SEED_PASSWORD_ADMIN` (>= 12 chars) or suspended if that is unset. The
dispatcher, courier, merchant and customer demo accounts are always suspended (never deleted, so parcels
and assignments that reference them stay intact). `SEED_PASSWORD_<ROLE>` for those roles is ignored.

---

## 7. Data Ownership & Migrations

- **Owned Tables:** `users`, `refresh_tokens`, `oauth_identities`, `email_otps`, `audit_logs`
- **Migrations (`core-api/migrations/`):**
  - `20261021000001_create_identity_tables.{up,down}.sql`
  - `20261021000002_seed_mock_users.{up,down}.sql`
  - `20261109000001_create_audit_logs.{up,down}.sql`
  - `20261112000001_create_email_otps.{up,down}.sql`
  - `20261115000001_grant_app_delete_otps_and_zone_codes.{up,down}.sql`
  - `20261127000001_users_soft_delete.{up,down}.sql`
- **Event Interactions:** Writes authentication and user-administration audit records; does not emit parcel lifecycle outbox events.

---

## 8. API Reference & Status

- Full endpoint contracts, payloads, and error envelopes: **[`API.md`](API.md)**.
- **Implementation Status:** Complete and verified via unit tests, PostgreSQL integration tests, and Playwright E2E RBAC matrix.
