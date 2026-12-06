# SwiftDrop Unified Web Application (`web/`)

Read the [SwiftDrop design spec](design.md) (the "Waybill" look) and the [design process guide](design.mdx) before building a screen. Complete the screen brief.

## Waybill redesign (20 November 2026)

The team agreed to replace the Apple Cupertino look. The whole app now uses the Waybill design from the "SwiftDrop UI Redesign" canvas; [`design.md`](design.md) is the binding spec and records the decision.

- **Tokens** (`src/index.css`, `tailwind.config.js`): paper `canvas`, ink `text`, signal `primary` (`#c2410c`), a `chrome` family for ink areas, `border-strong` for control borders and `status-info` for in-progress statuses. Every token has a dark value under `[data-theme="dark"]`.
- **Fonts:** Space Grotesk (headings), Inter (text) and JetBrains Mono (tracking numbers, money, times), self-hosted through `@fontsource-variable/*` and imported in `src/main.tsx`. No CSP change is needed. `vite.config.ts` never inlines font files as `data:` URLs, because the production CSP (`default-src 'self'`, no `font-src`) blocks `data:` fonts; keep it that way.
- **Google sign-in button:** sized to the width the form has (at most 360px), because Google treats `width` as a minimum; a fixed 360px pushed the sign-in page sideways on phones.
- **`index.html`:** `<body>` uses `bg-canvas text-text`, so overscroll and the short "Restoring your session…" screen show paper instead of the old dark slate.
- **One signal colour for all roles.** `data-role` stays on every layout root; per-role colours can come back by overriding four tokens per role in `index.css` (pending Design Owner confirmation).
- **Primitives:** uppercase status badges, `active` badges in the info blue, 600-weight buttons, `border-strong` on inputs, selects, checkboxes and outline buttons, mono uppercase table headers, and a connected step rail in `Stepper`.
- **Screens rebuilt:** the landing page (`/`), sign-in (`/auth/login`, split layout with a role panel), and the ops shell (`/ops/*`, ink sidebar). Register and password reset lost the blurred photo background. Portal screens follow through the restyled `m6-*` classes. All `data-testid` values are unchanged.
- `public/scratch-apple.html` and `public/login-bg.jpg` are no longer used by the app and are kept only as history.

After sign-in, the customer and merchant home pages share the same layout and display recent shipments and status counts from their account-scoped APIs. Counts describe the returned collection. Merchant integrations and customer business-account applications have separate sections.

The merchant home and orders page display the business profile, tenant ID, and approval status returned by the merchant API.

Users can open SwiftDrop Assistant using the floating chat icon at the bottom right of all public, customer, and merchant pages (mounted globally via `GlobalAssistant` in `src/App.tsx`, and hidden on `/auth/*` and staff `/ops/*` or `/courier/*` routes). The chat preserves a single in-memory transcript across route navigations and anonymous-to-authenticated sign-up/login (clearing automatically on logout or account switch to prevent cross-account leakage), and forwards the last 10 `history` messages with each request. For local development, Vite proxies the assistant API to port 8000 by default. Set `SWIFTDROP_AI_API_URL` to use another service origin.

The customer and merchant dashboards share the navigation header with their portal pages. On phones, navigation wraps below the brand and session action. Empty shipment lists link to the next action, and merchant profile errors have an independent retry.

## Optional Google Maps Pin & Location Resolution

- **Configuration (`web/.env.example`):** Set `VITE_GOOGLE_MAPS_API_KEY` to enable interactive Google Maps pin pickers and Places Autocomplete (`country: lk`). When unset, `LocationPicker` (`src/shared/components/LocationPicker.tsx`) is gracefully hidden and all address fields remain manual.
- **Pricing writes (`VITE_PRICING_WRITES`):** `false` by default. The admin pricing screen only reads rules until core-api ships create/change/deactivate; the screen no longer probes the server with POST/PUT/DELETE requests.
- **Session refresh:** `src/shared/lib/session-refresh.ts` is the single-flight `POST /api/v1/auth/refresh` shared by `AuthContext` and `portalRequest`. A `204` means there is no session to restore (signed-out visitor).
- **Customer Booking (`BookingPage.tsx`):** Optional `LocationPicker` on both Pickup and Drop-off. Places Autocomplete fills `address_line1`, `city`, `postal_code`, `latitude`, and `longitude`; dragging the pin or pasting a Google Maps link sets `latitude`/`longitude` and only fills empty text fields. Full Google Maps URLs are parsed client-side (`src/shared/lib/google-maps.ts`); short links (`maps.app.goo.gl`, `goo.gl/maps/*`) resolve via `POST /api/v1/locations/resolve-map-link`.
- **Merchant CSV Import & Docs (`MerchantOrderImport.tsx`, `MerchantDocs.tsx`):** Supports optional `pickup_postal_code`, `pickup_latitude`, `pickup_longitude`, `pickup_map_link`, `dropoff_postal_code`, `dropoff_latitude`, `dropoff_longitude`, and `dropoff_map_link` columns, resolving map links during CSV preview with automatic fallback to postal code.
- **Courier & Detail Views (`CourierDashboard.tsx`, `features/courier/*`, `CustomerParcelDetailDialog.tsx`, `OrderDetailDialog.tsx`, `ShipmentJourneyDialog.tsx`, `ParcelLookupPanel.tsx`):** Courier tasks show `Directions (Exact pin)` when exact coordinates exist, or both `Directions (Address)` and `Town area` (fallback centroid). Customer, merchant, and ops parcel detail views display a `View pin` link when coordinates are present.

## Courier Field PWA (`src/features/courier/` & `CourierDashboard.tsx`)

The Courier Portal (`/courier/dashboard`, `[data-role="COURIER"]`) is a mobile-first Field PWA built strictly on `@/shared/components/ui/` primitives and `design.md` tokens (`48–56px` gloved touch targets, high-contrast typographic stop cards, zero decorative images on stop cards):
- **Modular Architecture (`src/features/courier/`):**
  - `courierApi.ts`: React Query hooks for `GET/POST /api/v1/courier/shift`, `GET /api/v1/courier/parcels`, `POST /api/v1/courier/parcels/{id}/start-run`, `POST /api/v1/courier/runs/start-batch`, delivery attempt history, and QR payload extraction (`extractTrackingFromQr`).
  - `courierStore.ts`: Persisted Zustand preferences (`swiftdrop-courier-prefs`) for active tab, search/status/zone filters, sort mode, Sunlight Contrast Boost, onboarding dismissal, and today's field activity log.
  - `offlineQueue.ts`: IndexedDB (`swiftdrop-courier-offline-v1`) store for queuing Proof of Delivery and Failure reports offline and auto-flushing on `online` reconnect.
  - `CourierShell.tsx`: Sticky 56px field header (shift pill, online/offline indicator, sync trigger) + fixed 4-tab thumb-zone bottom navigation (`Stops`, `Scan`, `Activity`, `Shift`) with safe-area inset support and PWA `manifest.webmanifest`.
  - `StopsTab.tsx` & `StopCard.tsx`: High-volume search, status pills, dynamic zone filter, priority/zone/postal-code/oldest sorting, "Select all assigned" batch start, 1-tap `Call` & `Navigate`, `Start delivery`, `Deliver`, `Failed`, and attempt history.
  - `QrScannerTab.tsx`: Live camera QR waybill scanner (`jsqr`) with corner-bracket reticle and manual tracking fallback.
  - `PodDeliverySheet.tsx` & `ReportFailureSheet.tsx`: Full-screen mobile bottom sheets with 1-tap `"Same as recipient"`, JPEG-compressed camera photo capture + DPR-calibrated signature pad, 7 quick-tap failure reason tiles, and 3/3 terminal attempt warnings.
  - `ActivityTab.tsx` & `ShiftTab.tsx`: Pending offline sync queue, today's activity log, `Start/End shift` with Poka-Yoke confirmation when active `OUT_FOR_DELIVERY` stops remain, Sunlight Contrast Boost toggle, and First-Day Field Guide.

## Merchant Portal (`src/features/merchant/`)

The Merchant Portal (`/dashboard`, `/portal/merchants/*`, `[data-role="MERCHANT"]`) follows `design.md` (Transit Precision, Indigo accent `#4F46E5` / `#6366F1`) and serves 0-experience, experienced, and switching merchants across 0 to 100+ orders:
- `merchantApi.ts`: React Query hooks for `GET /merchants/me`, `GET/POST /merchant/orders`, `GET/POST/DELETE /merchants/me/api-keys`, `GET/POST/DELETE /merchants/me/webhooks`, `GET /merchants/webhook-event-types`, Sri Lankan phone normalization, and tracking-link helpers.
- `MerchantHome.tsx`: Dedicated merchant dashboard with 4 clickable KPI cards (In progress, Delivered with real delivery rate %, Needs attention, Total orders), 0-order 3-step onboarding cards, `merchant_reference` column, 1-click tracking-link copy, and compact Business Account sidebar.
- `MerchantOrdersPage.tsx`: High-volume orders table and responsive mobile cards with search across tracking ID / order ref / recipient / city, status filter, sort, page size (`20/50/100`), multi-select floating batch bar (`Print labels`, `Export CSV`, `Copy IDs`), and `OrderDetailDialog` with QR label printing.
- `MerchantCreateOrderPage.tsx` (`/portal/merchants/new`): Single-order booking form pre-filled with the merchant's saved business pickup address, postal-code zone resolution (`BookingZone`), quick parcel size presets, and instant QR label printing.
- `MerchantImportPage.tsx` (`/portal/merchants/import`) & `MerchantOrderImport.tsx`: Drag-and-drop CSV importer with 2-row sample template, default business pickup toggle, persistent column mapper (`localStorage`), inline row error editor, 5× concurrent submission, and batch QR label / results CSV export.
- `WaybillLabelSheet.tsx`: Print-ready 4×6 thermal / A4 QR shipping label sheet (single and multi-label batch printing) using `ParcelQrCode`.
- `MerchantDevelopersLayout.tsx`, `ApiKeysPage.tsx`, `WebhooksPage.tsx`, and `MerchantDocs.tsx`: Unified Developers hub with modal key/webhook creation, `last_used_at` / `expires_at` / `secret_last4` visibility, quota indicators, and honest sample payload inspection.

## Dispatcher Portal (`src/features/dispatcher-admin/`)

The Dispatcher workspace (`/ops/*`, `[data-role="DISPATCHER"]`, Telemetry Cyan `#0284C7` / `#38BDF8`) follows `design.md` (Management by Exception):
- `OpsLayout.tsx` & `OpsCommandPalette.tsx`: Dark `bg-chrome` sidebar with live waiting/exception count badges and an in-place `⌘K` Command Palette (`cmdk`) supporting quick screen navigation and smart tracking-ID extraction without leaving the active view.
- `DispatchBoardPanel.tsx` & `AssignParcelModal.tsx`: 4-metric telemetry strip (Waiting, Exceptions, On shift, Free capacity), search bars, SLA wait-time urgency badges (`< 2h`, `2–6h`, `> 6h`), multi-select floating Batch Assign bar, Human-in-the-Loop Auto-Balance dialog, Best-Fit courier sorting, and GPU `scaleX` capacity bars.
- `FleetPanel.tsx` & `fleetApi.ts`: 4-metric fleet summary, courier search, and Dispatcher Shift Override (`POST /api/v1/courier/shift`) directly from the fleet table.
- `FailedDeliveriesPanel.tsx`: Search, `Final try` urgency badge (`2/3` attempts), and multi-select floating Bulk Retry bar.
- `ShipmentsPanel.tsx`, `ReportsPanel.tsx`, & `ParcelLookupPanel.tsx`: Search, `'active'` transit badges, page-size selector (`20/50/100`), CSV export on Shipments and Reports, smart paste tracking extraction, and recent lookups history.

## Member 6 frontend

The customer and merchant workflows follow [`design.md`](design.md). From `web/`, run `npm ci` and `npm run dev`. Open `/track` for public tracking, `/auth/register` for registration, or sign in as a customer or merchant to open the corresponding portal. The static prototypes and `/design-preview` are separate review surfaces.

Public tracking and registration use the centered blue profile. Customer booking and merchant applications use the blue customer profile. Merchant orders, API keys, and webhooks use the teal merchant profile. On phones, merchant orders show tracking and status first, with reference and date below.

- **Customer:** Four-step quote and booking flow, server-issued tracking number, and merchant application/status.
- **Merchant:** Orders with search and status filters, CSV import with per-record results and retries, API key management, webhook registration and removal, and in-portal B2B integration documentation (`/portal/merchants/docs`) with interactive code samples (cURL, Node.js, Python), 16-column bulk CSV order ingestion reference with real Sri Lankan e-commerce examples, schema accordions, and HMAC verification guides.
- **Public tracking:** Redacted snapshot, event-driven refresh, and polling while the event stream reconnects. Accessible at `/track` and `/track/:trackingNumber` (with route aliases at `/tracking` and `/tracking/:trackingNumber` automatically redirecting to canonical `/track` paths).
- **Signed-in tracking:** Customers and merchants can open `/portal/tracking` (and `/portal/tracking/:trackingNumber`) to look up parcels they can access. Merchant tracking numbers link directly to this view. Signed-in tracking subscribes to the privacy-safe SSE stream (`/api/v1/tracking/public/{trackingNumber}/stream`) as a real-time wake-up trigger (falling back to 30s polling if SSE degrades) and automatically refetches both the authenticated tracking snapshot and `/parcels/{id}` detail so newly assigned courier details and the stage-gated `tel:` link appear immediately without a page reload.

Portal requests use `VITE_API_BASE_URL` (default `/api/v1`). Vite's local fallback only signs in a demo account. The workflows require the corresponding backend services to return data. See [API.md](API.md) for integration status, [test-ids.md](test-ids.md) for active selectors, and [M6_FRONTEND_AUDIT_REDESIGN_AND_ACTION_PLAN.md](M6_FRONTEND_AUDIT_REDESIGN_AND_ACTION_PLAN.md) for the complete audit, redesign and migration guide.

For local integration, Vite forwards tracking requests to the tracking service on port 8081 and the remaining API requests to Core API on port 8080. A real booking test needs a customer session and active pickup and delivery zones with a pricing rule.

Reloading a protected page restores a real session using the server-issued refresh cookie. Local demo sign-ins last until reload.

For live integration, start Vite with demo auth unset. By default it connects to Core API on port 8080 and Tracking API on port 8081. Set `SWIFTDROP_CORE_API_URL` and `SWIFTDROP_TRACKING_API_URL` before starting Vite if the team provides different service origins. Use the gateway origin for both variables when it serves both APIs.

For a UI-only preview, set `SWIFTDROP_DEMO_AUTH=1` and bind Vite to loopback. Demo credentials only open the frontend screens. Live API calls require a session issued by the real backend.

Booking prefills the sender's name and phone from the signed-in profile. The sender can edit both fields and enter the pickup address.

Customers enter postal codes in the booking form. SwiftDrop looks up the delivery zones before requesting a quote.

Pickup and delivery forms support browser address autofill with separate sender and recipient sections. Merchant order search and status filters apply to the full fetched list before it is displayed in pages of 20.

After booking, **View receipt** fetches the official receipt using the returned parcel ID when the parcels API supports it.

Clean UI update (6 November 2026): the design-preview routes now render the teal/ivory shipping UI directly. Removed theme-selection chrome, palette specifications, coordination notes, technical banners, reviewer state controls and simulated SSE connectivity. Sidebar navigation, forms, orders filters and the appearance toggle remain. A small **Sample data** label and action-specific feedback preserve honesty about incomplete integration. This change is presentation-only; real APIs and shared M7/auth code are not changed.

Clean UI verification: production build passed; browser checks exercised all four wizard steps and the unconnected confirmation message, orders navigation/search/zero-match result, and page-width checks at 1440px and 375px. No page-level horizontal overflow was observed at those widths. These checks do not establish real API integration or end-to-end authorization.

Theme-preview update (6 November 2026): `/design-preview` shows the earlier **Swift Signature (Teal & Warm Ivory)** direction with sample customer and merchant flows. See [`design.mdx`](design.mdx) for the Apple-style implementation baseline and [`test-ids.md`](test-ids.md) for selector coverage.

### Public Landing Page (`/`) (November 2026)
Implemented an authoritative, image-heavy public landing page (`src/features/landing/LandingPage.tsx`) mounted at the application root (`/`):
- **Hero & Utility**: Full-bleed cinematic logistics background with an instant interactive tracking input widget routing directly to `/track/:trackingNumber`.
- **Performance Strip**: 4-column metric bar featuring SLA percentages, average turnaround times, active dispatch zones, and base tariffs with tabular figures.
- **Photographic Feature Grid**: 3 photorealistic visual cards capturing doorstep collection (`feature-courier-fleet.jpg`), automated sorting (`feature-smart-sorting.jpg`), and digital proof of delivery (`feature-proof-delivery.jpg`).
- **Tabbed Solution Engine**: Unified comparison tabs (`Tabs`) displaying personal sender doorstep booking vs. B2B merchant CSV batch ingestion & REST API endpoints.
- **Island-Wide Dispatch Network**: Zone status grid highlighting Western, Central, Southern, and Express transit corridors.
- **Strict Compliance**: 100% composed from `@/shared/components/ui/` primitives with `data-role="PUBLIC"` scoping, zero raw elements, and zero arbitrary brackets. Tested cleanly with `npm run lint:ui` and `npm run build`.

### Authentication Screens Refinement (November 2026)
All primary authentication screens (`src/features/auth/LoginPage.tsx`, `src/features/auth/RegisterPage.tsx`, and `src/features/auth/ForgotPasswordPage.tsx`) follow `design.md` (Waybill, `[data-role="PUBLIC"]`):
- Composed strictly from authoritative primitives in `@/shared/components/ui/` (`Card`, `Button`, `Input`, `Label`, `Checkbox`, `Separator`, `Dialog`).
- Sign-in is a split layout: the form on paper on the left, an ink panel on the right listing where each role lands. Register and password reset use a 12px card on paper. No background photo, blur or glow effects.
- Integrated internal input affix buttons (`pr-10`) for password show/hide toggling without layout shifts.
- Three-step registration (Email → Verify → Details, shown with the shared `Stepper`): the customer enters their details only after `POST /api/v1/auth/register/verify-otp` confirms the emailed code. Includes the resend cooldown timer, 6-digit numeric input, terms checkbox, and a return to the code step (details kept) if the code expires before the account is created.
- Complete password recovery flow (`/auth/forgot-password`) with 2-step OTP verification, password confirmation, cooldown timer, and semantic status banners.
- Google OAuth button integrated directly into the login card using semantic button primitives and standard SVG glyphs.
- Fully preserved test IDs (`login-email-input`, `login-password-input`, `login-submit-btn`, `login-theme-preview-link`, `register-submit-btn`).
- Cleanly verified via `npm run lint:ui` with zero design governance violations.

## December 2026 Portal UX & Reliability Refinements

- **Unified Authentication (`LoginPage.tsx`):** Consolidated Google Sign-In into a single clean flow (live Google OIDC button when `VITE_GOOGLE_CLIENT_ID` is configured, or a clean dev mock sign-in dialog when unconfigured—eliminating duplicate Google buttons).
- **Admin Console (`/ops/overview`, `/ops/zones`, `/ops/pricing`, `/ops/merchants`, `/ops/users`, `/ops/settings`, `/ops/audit`):** Refined sticky sidebar layout, scrollable data containers, search & filter controls across all high-row tables (>7 rows), and server/client pagination aligned with `design.md`.
- **Dispatcher Board (`/ops/dispatch`):** Added dedicated scrollable courier roster panel, refined top search bar readability, and streamlined batch/reschedule modals.
- **Courier Field PWA (`CourierDashboard.tsx` & `src/features/courier/`):** Fixed stale `isOnline` closure on reconnect so queued IndexedDB proof-of-delivery and failed-attempt records auto-sync immediately on `window` `online` events.

### Frontend Architecture & Request Flow

```mermaid
flowchart LR
    Routes["React Router v6<br/>(6 [data-role] Portals)"] --> Guards["RequireAuth · RoleGuard · GuestOnly"]
    Guards --> Features["Feature Modules<br/>(auth · customer-merchant · merchant ·<br/>courier · dispatcher-admin · notifications)"]
    Features --> UI["Frozen UI Substrate<br/>(@/shared/components/ui/* · design.md)<br/>Enforced by npm run lint:ui"]
    Features --> Client["Central API Client + TanStack Query<br/>(In-Memory JWT · HttpOnly Refresh · Idempotency-Key)"]
    Features -.->|Courier Offline| IDB[("IndexedDB Offline Queue<br/>Auto-Sync on online")]
    Client -->|"/api/v1/*"| GW["Traefik Gateway / Vite Proxy"]
    GW --> Core["Core API (:8080)"]
    GW --> Track["Tracking API SSE (:8081)"]
    GW --> AI["AI Assistant SSE (:8000)"]
```

---

> **Application Type:** Single-Page Application (SPA) + Offline Courier PWA  
> **Tech Stack:** React 18, Vite 5, TypeScript (strict), Tailwind CSS, TanStack Query v5, Zustand, React Router v6, shadcn/ui (Radix)  
> **Primary Ownership:**  
> - **Member 6:** Customer & Merchant Portals (`src/features/customer-merchant/`, `src/features/merchant/`)  
> - **Member 7:** Dispatcher Board, Courier PWA & Admin Console (`src/features/dispatcher-admin/`, `src/features/courier/`)  
> - **Shared:** Application Shell, Auth & Frozen Design System (`src/app/`, `src/shared/`)  
> **Container Port:** `3000` (Nginx Alpine)  
> **API Contracts:** Co-located [`web/API.md`](./API.md) · **Design Spec:** [`web/design.md`](./design.md) · **Test IDs:** [`web/test-ids.md`](./test-ids.md)

---

## 1. Architectural Blueprint & Rationale

SwiftDrop adopts a **Unified Single-Page Application** architecture rather than splitting the client into multiple separate repositories or deployments.

### Why Unified SPA?
1. **Single Deployment & Port:** Built once into static assets and served via an optimized Nginx container on port `3000` behind the Traefik API Gateway. No complex multi-port routing or cross-origin overhead.
2. **Unified Authentication & RBAC Shell:** After sign-in, `/dashboard` displays the customer or merchant home. It routes admins to `/admin/dashboard`, dispatchers to `/dispatcher/dashboard`, and couriers to their delivery tasks at `/courier/dashboard`. Protected routes check the session role before rendering.
3. **Shared Design System:** A unified component system (buttons, modals, form inputs, status chips, notification toasts) ensures consistent brand visual standards across all portals.
4. **Feature-Sliced Isolation:** Code is isolated into dedicated feature folders (`customer-merchant` vs `dispatcher-admin`). Member 6 and Member 7 work in decoupled directories without merge conflicts.
5. **Route-Based Code Splitting:** Vite dynamically splits bundles at route boundaries (`React.lazy`). Customers never download the dispatcher board or admin reporting code.

---

## 2. Directory Structure

```text
web/
├── API.md                               # Consumed API contracts & schemas (Co-located)
├── README.md                            # Living frontend documentation (This file)
├── package.json                         # Dependencies and build scripts
├── vite.config.ts                       # Vite bundling configuration & path aliases
├── tsconfig.json                        # Strict TypeScript compiler options
├── tailwind.config.js                   # Design tokens, color palette & typography
├── public/                              # Static public assets (favicons, logos)
└── src/
    ├── app/                             # Core application shell & providers (Shared)
    │   ├── routes/                      # Route definitions with lazy-loaded views
    │   ├── providers/                   # AuthProvider, QueryClientProvider, ToastProvider
    │   ├── layouts/                     # PortalLayout, OpsLayout, PublicLayout, AuthLayout
    │   └── guards/                      # RequireAuth, RoleGuard, GuestOnly
    ├── shared/                          # Cross-cutting UI components & utilities (Shared)
    │   ├── api/                         # Axios/Fetch client, interceptors, error handler
    │   ├── components/                  # Button, Modal, Input, DataTable, Badge, Skeleton
    │   ├── hooks/                       # useAuth, useDebounce, useSSE, useNotification
    │   ├── types/                       # Shared models (User, Role, ApiEnvelope, ParcelStatus)
    │   └── utils/                       # formatLKR(cents), date helpers, validators
    └── features/
        ├── customer-merchant/           # Owned by Member 6 (Sajini)
        │   ├── auth/                    # Customer self-registration & login forms
        │   ├── booking/                 # Multi-step parcel booking wizard & fee estimation
        │   ├── tracking/                # Interactive tracking view & SSE live updates
        │   ├── orders/                  # Merchant bulk order creation & CSV upload
        │   └── settings/                # Merchant profile, API keys & webhook registration
        └── dispatcher-admin/            # Owned by Member 7
            ├── dispatch-board/          # Live courier assignment & unassigned parcel board
            ├── fleet/                   # Courier status, vehicle capacity & shift management
            ├── courier-mobile/          # Mobile-first courier task list & POD capture
            ├── ops/                     # Ops workspace shell for ADMIN and DISPATCHER (/ops/*): role-filtered side menu, routes and placeholders
            ├── admin-console/           # Admin console after sign-in (/admin/dashboard): tabs for zones, users, settings and the audit log; built on shared primitives with data-role="ADMIN" (design.md)
            ├── zones/                   # Admin delivery zones: ZonesPanel (list, create, edit, enable/disable) shown as a console tab; no separate /ops/zones route yet (shell owner)
            └── reports/                 # Operational metrics, SLA charts & audit logs
```

---

## 3. Role-Based Routing & Access Control Matrix

The router guards ensure strict authorization before any protected view is mounted:

| Path Pattern | Allowed Roles | Feature Owner | Description |
| :--- | :--- | :---: | :--- |
| `/auth/login` | *Public / Guest* | Shared | Unified authentication screen (email & password / SSO). |
| `/auth/register` | *Public / Guest* | Member 6 | Customer self-registration form. |
| `/track/:trackingNumber` | *Public* | Member 6 | Sanitized public shipment tracker (SSE real-time stream, **SEC-009** masked). |
| `/portal/dashboard` | `CUSTOMER`, `MERCHANT` | Member 6 | Customer shipment overview, recent activity, quick booking action. |
| `/portal/book` | `CUSTOMER`, `MERCHANT` | Member 6 | Multi-step parcel booking wizard with live fee estimation (`/pricing/quotes`). |
| `/portal/tracking` | `CUSTOMER`, `MERCHANT` | Member 6 | Authenticated tracking view with full delivery history and receipt download. |
| `/portal/merchants/apply` | `CUSTOMER`, `MERCHANT` | Member 6 | Merchant onboarding application form. |
| `/portal/merchants/orders` | `MERCHANT` | Member 6 | Merchant B2B batch order ingestion, CSV upload, and label generation. |
| `/portal/merchants/api-keys`| `MERCHANT` | Member 6 | Machine-to-machine API key management & one-time copy modal. |
| `/portal/merchants/webhooks`| `MERCHANT` | Member 6 | Webhook endpoint registration & one-time signing secret modal. |
| `/ops/dispatch` | `DISPATCHER`, `ADMIN` | Member 7 | Dispatch board: waiting parcels and couriers for a zone (`GET /api/v1/dispatch/board`, reloads every 30 s), assign (`POST /dispatch/assignments`) or reassign a failed parcel (`POST /dispatch/parcels/{id}/reschedule`). |
| `/ops/shipments` | `DISPATCHER`, `ADMIN` | Member 7 | All Shipments browser: scrollable paginated list of all parcels across all lifecycle states (`GET /api/v1/parcels`), status tabs, zone filter, and inline milestone journey inspection modal (`GET /api/v1/tracking/:trackingNumber`). |
| `/dispatcher/dashboard` | `DISPATCHER` | Member 7 | Live dispatch board: unassigned parcel queue, courier workloads, parcel assignment, and courier fleet onboarding modal (`POST /api/v1/dispatch/couriers`). |
| `/ops/couriers` | `ADMIN`, `DISPATCHER` | Member 7 | Fleet: couriers with shift, zone, vehicle and workload (`GET /api/v1/dispatch/couriers`), and adding a courier (`POST /api/v1/dispatch/couriers`). Shift is shown, not edited. |
| `/ops/zones` | `ADMIN` | Member 7 | Delivery zone geometry, base tariffs, and operational boundary setup. |
| `/ops/pricing` | `ADMIN` | Member 7 | Pricing rules: base fee and rate per kg for each route; add, change (new version), deactivate. Lists the live rules (read only until Member 2 ships the write routes); labelled SAMPLE data only if the endpoint is missing. |
| `/ops/reports` | `ADMIN`, `DISPATCHER` | Member 7 | Deliveries per day for a Sri Lanka date range (`GET /api/v1/admin/reports/deliveries`). Read only. |
| `/courier/tasks` | `COURIER` | Member 7 | Mobile-responsive courier route, pickup/delivery tasks, barcode scanner. |
| `/courier/dashboard` | `COURIER` | Member 7 | Mobile-first courier workspace: shift toggle, assigned manifest (`GET /api/v1/courier/parcels`), single & batch run initiation (`POST /courier/runs/start-batch`), live camera viewfinder with snapshot capture, interactive signature canvas pad with SVG export, rich delivery completion alerts (`POST /deliveries/{id}/complete`), and delivery attempt history modal audit trail (`GET /api/v1/deliveries/parcels/{id}`). |
| `/courier/tasks/:id/pod` | `COURIER` | Member 7 | Proof-of-delivery capture (camera photo upload, recipient signature). |

**Ops workspace status (Member 7):** `/ops/*` is served by `src/features/dispatcher-admin/ops/` for `ADMIN` and `DISPATCHER`. The side menu lists only the pages the signed-in role can open, and a page above the role shows an access message. Built now: `/ops/users` (ADMIN: the real `GET /api/v1/admin/users` with server paging `limit`/`offset` and a role filter, plus role change and suspend/reactivate through `PUT .../role` and `PUT .../status`; the API has no name or email search, so the search box looks only at the accounts on the current page and says so), `/ops/zones`, `/ops/settings`, `/ops/pricing` (ADMIN: pricing rules per route as a base fee and a rate per kg in integer LKR cents, shown as LKR. The screen never calculates a price; quotes still come from `POST /api/v1/pricing/quotes`. **The list is live**: it reads `GET /api/v1/admin/pricing-rules` (ADMIN, with `page`, `per_page`, `origin_zone_id`, `destination_zone_id`, `is_active`), so it shows the real seeded rules. **The server has no create, change or deactivate routes yet**, so on live data the page is read only: it says so, and Add rule, Change and Deactivate are hidden instead of pretending to work. Before showing them the screen checks that `POST /admin/pricing-rules`, `PUT /admin/pricing-rules/{id}` and `DELETE /admin/pricing-rules/{id}` exist, using three requests with no token (the server rejects them before doing anything), so the buttons appear on their own when Member 2 ships the routes in this shape: `POST` with `Idempotency-Key` creates a rule, `PUT` with `expected_version` makes a new version, `DELETE ...?expected_version=n` deactivates, a stale version is `409 CONCURRENT_MODIFICATION`, and an overlapping active rule on the same route is a 409. Only if the list route itself answers 404 or 405 does the screen fall back to an in-memory SAMPLE API (`pricing/mockPricingApi.ts`) with a "Sample data" banner. Local run: Vite fakes sign-in with a demo account unless `SWIFTDROP_CORE_API_URL` is set, so start it with `SWIFTDROP_CORE_API_URL=http://127.0.0.1:8080` to use the real backend) `/ops/merchants` (ADMIN: the merchant list with a status filter and `page`/`per_page` paging, and the merchant page `/ops/merchants/:id`. The page shows only the changes the merchant's status allows (pending: approve, reject; approved: suspend, disable; suspended: reinstate, disable; rejected and disabled: none), each confirmed in a window that sends `expected_version`. A reason of 5 to 500 characters is asked for reject, suspend and disable only; the server discards a reason for approve and reinstate. A `409 MERCHANT_VERSION_CONFLICT` or `MERCHANT_INVALID_TRANSITION` reloads the merchant, keeps the typed reason and says what changed. Backend notes: approving does give the owner account the Merchant role (the wiring adapter in `cmd/api/wiring_merchants.go` sets `role=MERCHANT` and `tenant_id` to the merchant id; the no-op `RoleAssigner` in the merchants package is only the fallback when identity is not wired), and nothing takes that role back if the merchant is later suspended, disabled or rejected-after-approval, which Member 1 and Member 4 may want to decide; merchant audit rows keep before/after under nested `previous`/`new` keys and the admin audit reader now understands that, and an unknown `status` filter returns an empty list instead of 422), `/ops/failed-deliveries` (ADMIN and DISPATCHER: no endpoint lists failed attempts across parcels, so the list is the `ATTEMPT_FAILED` parcels from `GET /dispatch/board`, with each parcel's reasons from `GET /deliveries/parcels/{id}` (up to 50 per refresh, five at a time). Filter by last failure reason, view every attempt, and schedule a retry through `POST /dispatch/parcels/{id}/reschedule` in the same courier window as the dispatch board; the API has no retry date, only a courier and notes. Known backend problems, reported to Member 3: the board endpoint answers 500 (see dispatch), the history endpoint also answered 500 for an unknown parcel id, and history attempts use `attempt_id` and `reason_code` instead of the documented `id` and `failure_reason_code`; the screen accepts both), `/ops/dispatch` (ADMIN and DISPATCHER: zone picker, waiting parcels oldest first, couriers with shift and load, an assign window that greys out couriers who are off shift or full, and a 30 second reload that pauses while the window is open or the tab is hidden. Reassign covers parcels whose attempt failed; cancelling an existing assignment is not offered because the board lists no assigned parcels or assignment ids. Known backend problems, reported to Member 3: `GET /dispatch/board` answers 500 because its SQL reads `parcels.current_status` but the column is `status`, it does not filter parcels by zone, and it names courier fields `courier_id`, `name`, `active_assignments` unlike `API.md`; the screen accepts both names and shows the API error with its reference id until the endpoint is fixed), `/ops/couriers` (ADMIN and DISPATCHER: fleet list with shift, zone, vehicle and parcels against capacity; add a courier from an account that has the Courier role. Admins pick the account from a list, dispatchers enter its id because they cannot read the user list. Shift is display only: `POST /courier/shift` changes the caller's own shift. The running list endpoint returns the domain struct, not the shape in the dispatch `API.md`, so the screen accepts both and shows a dash for a workload the API does not send; reported to Member 3), `/ops/reports` (ADMIN and DISPATCHER: delivered, failed, success rate and a per-day table for a date range; numbers come from the parcel status history; if the server ever answers with a stand-in source, the screen shows a short "Delivery figures are not available yet" note instead of the server's internal text), `/ops/audit` (ADMIN, read only: server-side filters for change, target type, target id, done by and a Sri Lanka date range, with `page`/`per_page` paging). Every `/ops` page is built shows a "not built yet" page with no data. `/admin/dashboard` still serves the admin console. The routes are mounted with one line in `App.tsx` (`{opsRoutes}`, marker `TEMP-M7-OPS-ROUTES`).

---

## 4. Shared API Client & Authentication Guarantees

Sign-in, customer registration, profile completion, and customer and merchant portal errors show a request reference when available. Include it when reporting a failed request.

All backend HTTP requests flow through a central client configured in `src/shared/api/`:
- **Base URL:** Driven by `VITE_API_BASE_URL` (defaulting to `/api/v1` through the reverse proxy).
- **JWT Storage:** Short-lived access tokens (15 minutes) are stored **only in memory** in React `AuthContext`. Tokens are never written to `localStorage` or `sessionStorage`.
- **JWT Injection:** Outgoing requests automatically inject `Authorization: Bearer <accessToken>`.
- **Transparent Refresh:** On receiving `401 Unauthorized`, the client dispatches `POST /api/v1/auth/refresh` using the `HttpOnly` refresh cookie before retrying the failed request.
- **Tenant Context:** Multi-tenant isolation is derived server-side from authenticated JWT claims (`tenant_id`); client-supplied headers cannot override server-verified tenant identity.
- **Zero Client-Side Calculation:** Frontend components **never calculate delivery fees or determine valid status transitions independently**. All prices and statuses are fetched authoritatively from Core API endpoints.
- **One-Time Secret Display:** Newly created API keys (`sd_live_*`) and webhook secrets (`whsec_*`) are presented in an emergency modal dialog and held only in transient component memory; they are permanently purged upon closing.
- **Credential & Webhook Removal Modal:** Revoking an API key or deleting a webhook opens a centered modal confirmation dialog (`Dialog`) warning of traffic/authentication cessation, preventing accidental credential deletion without inline card shifts.
- **Idempotency Header:** All non-idempotent mutation requests (`POST /api/v1/parcels`, etc.) MUST inject `Idempotency-Key: <uuid-v4>`.
- **Public Masking:** Public tracking views (`/track/:trackingNumber`) MUST redact recipient phone, full street address, and proof attachments.

---

## 5. Frontend Engineering Ruleset & Invariant Enforcement

Every developer and AI agent contributing to `web/` must adhere to the formal rulesets:
- **Cursor IDE Rule:** [`.cursor/rules/frontend.mdc`](../.cursor/rules/frontend.mdc)
- **Antigravity Rule:** [`.agents/rules/frontend.md`](../.agents/rules/frontend.md)
- **Claude Code Guide:** [`web/CLAUDE.md`](CLAUDE.md)
- **Master Ruleset & Implementation Plan:** Detailed plan covering state management, tokens, role guards, and design tokens is located in the repository artifacts.

### Key Invariants Summary:
1. **Pricing Invariant:** Quotes must be obtained via `POST /api/v1/pricing/quote`; pass the returned `quote_id` during booking. Never compute fee totals client-side.
2. **State Transition Invariant:** Aggregate transitions are governed solely by the backend `Parcel` root; never simulate or update statuses directly.
3. **Dual-Token Storage Invariant:** Access tokens remain strictly in-memory (`AuthContext`); refresh tokens remain in `HttpOnly`, `SameSite=Strict` cookies. Never use `localStorage` or `sessionStorage` for tokens.
4. **Currency Invariant:** Financial values are stored and transferred as integer cents in Sri Lankan Rupees (LKR). Format using `formatLKR(cents)` (e.g. `45000` &rarr; `LKR 450.00`).

---

## 6. Testing Strategy & Execution

### 6.1 Unit & Component Testing (Vitest + React Testing Library)
- **Tooling:** Vitest with `@testing-library/react` and `@testing-library/jest-dom`.
- **Target Coverage:**
  - Currency and date formatting utilities (`formatLKR`).
  - Custom hooks (`useAuth`, `useSSE`, `useDebounce`).
  - Zod validation schemas for booking and merchant ingestion.
  - Route guards (`RequireAuth`, `RoleGuard`, `GuestOnly`).
  - Five core component states (`Loading`, `Empty`, `Validation Error`, `Server Error`, `Success`).

### 6.2 End-to-End Testing (Playwright)
- **Tooling:** `@playwright/test` running in headless CI and interactive UI modes.
- **Architecture:** Page Object Models (POM) in `web/tests/e2e/pages/`.
- **Critical Journeys Covered:**
  1. **Customer Booking Journey:** Form completion &rarr; live pricing quote countdown &rarr; idempotent submission &rarr; tracking number & receipt view.
  2. **Public Tracking Redaction Journey:** Visit `/track/:trackingNumber` as anonymous visitor &rarr; verify milestone timeline &rarr; verify phone, address, and proof photos are scrubbed.
  3. **Dispatch & Courier POD Journey:** Dispatcher assigns parcel &rarr; Courier accepts on mobile viewport &rarr; captures signature canvas and photo &rarr; status updates to `DELIVERED`.
  4. **Failed Attempt & Reschedule Journey:** Courier logs failure with reason code &rarr; `ATTEMPT_FAILED` &rarr; Dispatcher authorizes re-attempt.
  5. **RBAC Guard Enforcement:** Customer attempting to access `/ops/*` receives 403 Forbidden.

---

## 7. Interactive Design Showcases & Component Studios

The [M6 UI review guide](M6-UI-REVIEW.md) explains how to open the customer and merchant preview and what to review. Two standalone component showcases in `web/public/` can be opened directly or served by Vite:

1. **`web/public/scratch.html` (Option 3 · Swift Signature Showcase)**:
   - Evaluates the Teal & Warm Ivory design theme.
   - Comprehensive component catalog with 4-step booking progression, courier POD signature capture, live pricing countdown, and transit milestone tracking.

2. **`web/public/scratch-apple.html` (Apple Cupertino & Shadcn/UI Interactive Studio)**:
   - **4 Design Archetypes:** Apple Cupertino (`data-style="apple"`), Linear/Craft (`data-style="linear"`), Framed Sheet (`data-style="framed"`), and Swift Signature (`data-style="swiftsig"`).
   - **Dynamic Accent Color Picker:** 7 calibrated operational accent colors (Apple Blue, Swift Teal, Zinc Slate, Oxford Navy, Amber, Emerald, Crimson) plus arbitrary native hex picker with live CSS custom property updates.
   - **Shadcn/UI Component Primitives:** Accordion with rotating chevrons, Dialog modal with zoom-in backdrop, Toast notification banner with auto-dismiss, Tooltips, Spring toggle switches, Shimmer skeleton loaders, Tabs, and tactile buttons with active press feedback (`scale(0.98)`).
   - **Recommended Micro-Animations:** Apple-standard cubic bezier easing (`cubic-bezier(0.16, 1, 0.3, 1)`), 150ms–220ms durations, zero sluggish ease-in animations.
   - **Embedded Lucide SVG Icons:** High-precision SVG iconography across navigation, actions, form inputs, status chips, and a dedicated 20-icon logistics catalog.
   - **Taste-Skill Anti-Slop Compliant:** Strictly enforces `color-on-data <= 3%`, zero resting card shadows, zero purple/violet gradients, and verified via `taste-skill/scripts/lint.mjs --app` (`0 FAIL, 0 WARN`).

### Dispatcher Dashboard & Zone-Based Fleet Filtering (November 2026)
The Dispatcher workspace (`src/features/dashboards/DispatcherDashboard.tsx`) features live operational fleet management:
- **Operating Zone Filter Toolbar**: An interactive `<NativeSelect>` toolbar above the board allowing dispatchers to switch between *All Operational Zones* and specific regions (e.g. *Colombo Central*, *Kandy*).
- **Synchronized Data Fetching**: Changing the zone synchronizes both `GET /api/v1/dispatch/board?zone_id=...` (filtering unassigned and assigned parcel queues) and `GET /api/v1/dispatch/couriers?zone_id=...` (filtering active couriers in the zone).
- **Courier Roster Card**: Displays active couriers for the selected zone with their real-time parcel assignment counts (`active_assignments of max_capacity`), vehicle classification badges, and shift status indicators.
- **Scoped Parcel Assignment**: Unassigned parcels can be immediately assigned to on-shift couriers having available capacity within the active zone.
- **Courier Assignment Cancellation ("Unassign")**: Dispatchers can cancel an active courier assignment directly from the Assigned Parcels card via an accessible `<Dialog>` modal requiring an audit reason. Cancelling terminates the assignment (`POST /api/v1/dispatch/assignments/:id/cancel`), decrements driver workload, and returns the parcel to the unassigned queue as `CREATED`.
- **Supervised Failed Parcel Rescheduling**: Parcels that failed a delivery attempt (`ATTEMPT_FAILED`) are clearly flagged in the unassigned queue with an `Attempt Failed` badge. Dispatchers can click **Reschedule** (`data-testid="reschedule-btn"`) to open an accessible modal capturing supervisor reattempt instructions and customer delivery window constraints (`notes`), re-dispatching the shipment (`POST /api/v1/dispatch/parcels/:id/reschedule`) per ADR-004.
- **Administrative Courier Shift Management**: Dispatchers can manage driver shifts directly within the Courier Roster card via one-click shift actions (**Start shift**, **Break**, **Resume shift**, **End shift**), invoking `POST /api/v1/courier/shift` with administrative override. Couriers transitioned off-shift or onto break are automatically removed from assignment dropdowns.
- **Transparent Session Recovery**: The shared API client (`portalRequest`) transparently detects HTTP 401 token expirations, executes silent session recovery against `/api/v1/auth/refresh` using the secure HttpOnly cookie, broadcasts a synchronization event to `AuthContext`, and retries the failed operation seamlessly without blocking the user.
- **Courier Onboarding Modal**: Onboards eligible users holding the `COURIER` role via `GET /api/v1/dispatch/couriers/candidates` and `POST /api/v1/dispatch/couriers`.
- **Strict UI Governance**: 100% composed from `@/shared/components/ui/` primitives with `data-role="DISPATCHER"`, zero raw elements, and zero arbitrary Tailwind brackets.

### Ops Workspace: Candidate Selection & Parcel Tracking Lookup (November 2026)
Added two key operational capabilities to the Dispatcher and Admin operations workspace (`/ops/*`):
- **Courier Candidate Dropdown (`/ops/couriers`):** In `AddCourierModal.tsx`, unified courier onboarding across both `ADMIN` and `DISPATCHER` roles to consume `GET /api/v1/dispatch/couriers/candidates`. Dispatchers no longer have to manually type raw UUIDs; they can select directly from unassigned identity accounts possessing the `COURIER` role, with a manual UUID entry toggle available for fallback.
- **Operational Parcel Tracking Lookup (`/ops/tracking`):** Introduced a dedicated tracking search and milestone timeline panel (`src/features/dispatcher-admin/tracking/ParcelLookupPanel.tsx`) mounted at `/ops/tracking` and registered in `OPS_NAV`. Dispatchers and Admins can query any parcel by tracking number (`SD-YYYYMMDD-XXXXXX`), inspecting its current status, destination zone/city, and chronological milestone journey (`GET /api/v1/tracking/:trackingNumber`) with wholesale financial margins and PII strictly redacted. Features contextual deep links to the Dispatch Board (`CREATED`) and Failed Deliveries (`ATTEMPT_FAILED`).

### Ops Workspace: All Shipments Browser (`/ops/shipments`) (November 2026)
Added an authoritative, scrollable All Shipments operational browser (`src/features/dispatcher-admin/shipments/ShipmentsPanel.tsx`) mounted at `/ops/shipments` and registered in `OPS_NAV`:
- **Complete Operational Visibility:** Dispatchers and Admins can scroll and inspect all parcels across all 9 lifecycle states (`CREATED`, `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `ATTEMPT_FAILED`, `RETURNED`, `CANCELLED`) without needing to know tracking numbers beforehand.
- **Status Filter Tabs & Zone Selector:** Interactive status filter pills (`All`, `Created`, `Assigned`, `In Transit`, `Out for Delivery`, `Delivered`, `Failed`, `Returned`, `Cancelled`) and a zone dropdown selector querying `listZoneOptions`.
- **Inline Milestone Journey Modal:** Direct "View Journey" inspection button per parcel row that queries `getParcelTracking(token, trackingNumber)` with seamless fallback to `getParcelHistory(token, parcelId)` to display routing metadata and the chronological milestone timeline with role badges.
- **Strict Design Token & Apple HIG Compliance:** Composed 100% with `@/shared/components/ui/` primitives (`Card`, `Table`, `Badge`, `Button`, `Select`, `Dialog`, `Skeleton`), zero raw elements, zero arbitrary hex codes, responsive touch targets (`touch:min-h-[44px]`), and validated cleanly via `npm run lint:ui` and `npm run build`.

---

## 8. Development & Verification Commands

```bash
# Navigate to web frontend workspace
cd web

# Install dependencies (Node.js 20+)
npm install

# Run Vite development server (HMR enabled on http://localhost:3000)
npm run dev

# Run TypeScript type-checking & ESLint
npm run lint

# Run unit and component tests (Vitest)
npm run test:unit

# Run unit tests with coverage
npm run test:unit:coverage

# Run End-to-End tests (Playwright)
npm run test:e2e

# Run Playwright tests with interactive UI
npx playwright test --ui

# Build production bundle with minification and gzip optimization
npm run build

# Preview production build locally
npm run preview
```

---


### In-Web Real-Time Notification System (November 2026)
Implemented an authenticated in-web notification pipeline for all user consoles (Admin, Dispatcher, Courier, Customer, Merchant):
- **Notification Stream Hook (`useNotificationStream`)**: Connects to the Tracking API SSE endpoint (`/api/v1/notifications/stream?token=<jwt>`) using the authenticated session access token. Features automatic reconnect with exponential backoff and jitter.
- **Notification Context (`NotificationProvider`)**: Holds in-memory notification list and unread counter. Dispatches instant `toast()` alerts via `sonner` when live delivery events or exceptions arrive.
- **Toast Notifications (`<Toaster />`)**: Authoritative `<Toaster />` from `@/shared/components/ui/sonner` mounted at the root in `src/App.tsx`.
- **Interactive Notification Bell (`NotificationBell`)**:
  - Mounted in `DashboardLayout.tsx` (Admin, Dispatcher, Courier) and `PortalLayout.tsx` (Customer, Merchant).
  - Displays unread counter badge.
  - Dropdown menu allows viewing recent notification items, reading full details, one-click "Mark all read", and a persistent footer action ("View all notifications") linking directly to `/notifications`.
  - 100% compliant with Apple HIG, `@/shared/components/ui/` primitives, and zero arbitrary brackets.
- **Dedicated Notifications Inbox Page (`NotificationsPage` at `/notifications`)**:
  - Protected inbox view accessible to all authenticated roles (`<ProtectedRoute><NotificationsPage /></ProtectedRoute>`).
  - Contextual layout encapsulation: dynamically adapts between `DashboardLayout` for operational roles (`ADMIN`, `DISPATCHER`, `COURIER`) and `PortalLayout` for customer and merchant tenants (`CUSTOMER`, `MERCHANT`).
  - Filter tabs powered by `@/shared/components/ui/tabs`: easily toggle between 'All' and 'Unread' notifications with active counts.
  - Rich notification cards built with `@/shared/components/ui/card` and `Badge`, featuring event-type badges, title, relative timestamps, body text, individual "Mark as read" actions, and direct-action tracking links (`/track/{trackingNumber}`) when `metadata.tracking_number` is present.
  - Global "Mark all as read" action and responsive empty states for both unread and total inbox streams.

## 9. Living Documentation Maintenance Policy
- **Member 6** synchronously updates this document and [`web/API.md`](./API.md) whenever new customer or merchant routes, workflows, or views are introduced.
- **Member 7** synchronously updates this document and [`web/API.md`](./API.md) whenever new dispatcher boards, courier mobile workflows, or admin views are added.
- **Zero Drift:** Any change affecting routing, shared API contracts, or role guards must be documented here synchronously with code modifications.

### Admin Portal UX Refinement (December 2026)
- **Unified Entry & Overview (`/ops/overview`)**: Redirected `/admin/dashboard` to `/ops` (`homePathFor('ADMIN')` → `/ops/overview`). Added `AdminOverviewPanel` with a 4-tile clickable KPI strip (`Pending merchants`, `Active zones`, `Pricing rules`, `Accounts`), live attention queue, and recent audit changes. Added live `Pending merchants` sidebar badge in `OpsLayout` and Admin quick actions in `OpsCommandPalette` (`⌘K`).
- **Merchants & Users (`MerchantsPanel`, `MerchantDetailPage`, `UsersPanel`)**: Added 4-tile clickable KPI strips, client-side search on loaded rows, URL `?status=` sync, CSV export via `csvExport.ts`, `1.5px` Lucide stroke alignment, and `View audit history` deep links on `MerchantDetailPage`.
- **Delivery Zones & Pricing (`ZonesPanel`, `PricingPanel`, `zonesApi`)**: Added 4-tile KPI strips, zone search/status filters, live 5-digit postal code coverage checker (`GET /api/v1/zones?postal_code=...`), flattened pricing filter toolbar, CSV exports, and per-zone audit history links.
- **Settings & Audit Log (`SettingsPanel`, `AuditLogPanel`)**: Simplified settings copy with per-setting audit history links; upgraded `AuditLogPanel` with URL query-parameter deep linking, quick target-type filter pills, Before/After changed-field diff view, and CSV export.
