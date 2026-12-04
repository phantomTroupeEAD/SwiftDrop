---
name: SwiftDrop Design System — Transit Precision
version: 2.0.0
spec: awesome-design-md/v1
status: canonical
stack:
  framework: React 18 + TypeScript (strict)
  styling: Tailwind CSS 3 + CSS Custom Properties
  primitives: Radix UI + shadcn/ui (@/shared/components/ui/)
  icons: Lucide React (1.5px stroke)
  motion: GPU-composited CSS transitions & spring-calibrated keyframes
  fonts:
    display: "'Space Grotesk', 'Plus Jakarta Sans', system-ui, sans-serif"
    sans: "'Inter', system-ui, -apple-system, sans-serif"
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
colors:
  light:
    canvas: "#F8FAFC"
    surface: "#FFFFFF"
    surface-subtle: "#F1F5F9"
    surface-active: "#E2E8F0"
    border: "#E2E8F0"
    border-subtle: "#F1F5F9"
    border-strong: "#94A3B8"
    ink: "#0F172A"
    ink-secondary: "#475569"
    ink-muted: "#64748B"
    chrome: "#0B1120"
    chrome-foreground: "#F8FAFC"
  dark:
    canvas: "#090B10"
    surface: "#11151E"
    surface-subtle: "#181D29"
    surface-active: "#222938"
    border: "#1E2636"
    border-subtle: "#161C28"
    border-strong: "#475569"
    ink: "#F8FAFC"
    ink-secondary: "#CBD5E1"
    ink-muted: "#94A3B8"
    chrome: "#05070B"
    chrome-foreground: "#F8FAFC"
  role-accents:
    public-customer-light: "#2563EB"
    public-customer-dark: "#3B82F6"
    merchant-light: "#4F46E5"
    merchant-dark: "#6366F1"
    dispatcher-light: "#0284C7"
    dispatcher-dark: "#38BDF8"
    courier-light: "#EA580C"
    courier-dark: "#FB923C"
    admin-light: "#1E293B"
    admin-dark: "#94A3B8"
  semantic:
    success: "#059669"
    success-bg-light: "#D1FAE5"
    success-bg-dark: "#064E3B"
    info: "#0284C7"
    info-bg-light: "#E0F2FE"
    info-bg-dark: "#0C4A6E"
    warning: "#D97706"
    warning-bg-light: "#FEF3C7"
    warning-bg-dark: "#78350F"
    danger: "#DC2626"
    danger-bg-light: "#FEE2E2"
    danger-bg-dark: "#7F1D1D"
typography:
  display-xl: { font: display, size: "clamp(2.25rem, 4vw, 3.5rem)", weight: 600, lineHeight: 1.08, tracking: "-0.025em" }
  heading-lg: { font: display, size: "1.75rem", weight: 600, lineHeight: 1.2, tracking: "-0.02em" }
  heading-md: { font: sans, size: "1.25rem", weight: 600, lineHeight: 1.3, tracking: "-0.01em" }
  heading-sm: { font: sans, size: "1rem", weight: 600, lineHeight: 1.4, tracking: "0em" }
  body-md: { font: sans, size: "1rem", weight: 400, lineHeight: 1.5, tracking: "0em" }
  body-sm: { font: sans, size: "0.875rem", weight: 400, lineHeight: 1.45, tracking: "0em" }
  caption: { font: sans, size: "0.75rem", weight: 500, lineHeight: 1.35, tracking: "0em" }
  mono-data: { font: mono, size: "0.8125rem", weight: 500, lineHeight: 1.4, numeric: "tabular-nums" }
radii:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  full: "9999px"
motion:
  instant: "80ms"
  fast: "150ms"
  normal: "220ms"
  drawer: "260ms"
  ease-out: "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-in: "cubic-bezier(0.4, 0, 1, 1)"
---

# SwiftDrop Design System Specification (`design.md`)

> **Visual Direction:** **Transit Precision** — High-clarity cartographic telemetry meets Linear/Stripe operational ergonomics.  
> **Scope:** Complete, greenfield UI architecture covering all 6 user roles (`PUBLIC`, `CUSTOMER`, `MERCHANT`, `COURIER`, `DISPATCHER`, `ADMIN`), every window/route, every interactive component, motion choreography, vector illustration language, and exhaustive element state matrices.

---

## 1. Visual Theme, Product World & Anti-Slop Philosophy

### 1.1 The Product World
SwiftDrop is a real-time parcel delivery and courier management platform. Its interface is an **operational instrument**, not a marketing brochure:
- **Customer & Public:** Calm, trustworthy, and transparent—like tracking a live flight or Stripe payment receipt. Zero clutter; the parcel's state is the hero.
- **Merchant:** Developer-grade precision inspired by Stripe, Vercel, and Resend—clean key management, live webhook payload inspection, and frictionless bulk order CSV/JSON import.
- **Dispatcher & Admin:** High-density command center built on **Management by Exception**—anomalies, failed deliveries, and unassigned SLA-risk parcels surface immediately while healthy transit recedes.
- **Courier (Field PWA):** One-handed, thumb-zone ergonomic tool engineered for **direct outdoor sunlight** (WCAG AAA 7:1 text contrast), gloved touch targets (`≥48px`), and intermittent connectivity.

### 1.2 Strict Anti-Slop Guardrails (Hallmark + Unslop Floor)
Every screen must pass these non-negotiable rules:
1. **No AI-template clichés:** Never use purple-to-blue gradients, glowing neon orbs, glassmorphism (`backdrop-blur`) on standard cards, `New ✨` badges, emoji icons, or greeting headlines (`Welcome back, Alex! 👋`).
2. **Sentence case everywhere:** Labels, table headers, navigation items, and badges use **sentence case** (`Dispatch board`, `Paid this month`)—never `ALL CAPS` with wide letter-spacing.
3. **Zero `transition: all` or layout animation:** Never animate `width`, `height`, `top`, `left`, or `margin`. Animate only GPU-composited `transform`, `opacity`, and SVG `stroke-dashoffset`.
4. **Quiet chrome, purposeful richness:** Navigation, sidebars, and borders remain neutral slate. Richness lives in **one focal moment per screen**: a live SVG route vector, a crisp cartographic map, a structured milestone timeline, or a clean data chart.
5. **Single icon system & column alignment:** Use `lucide-react` exclusively at `16px` or `18px` with `1.5px` stroke. Icons sit in fixed-width columns so labels align vertically.
6. **Tabular numbers everywhere:** All tracking IDs, currency (`LKR`), weights, distances, counts, and timestamps use `font-variant-numeric: tabular-nums` in `JetBrains Mono` or numeric sans so live SSE updates never cause layout jitter.

---

## 2. Human-Computer Interaction (HCI) Foundations

Every layout, control, and workflow in SwiftDrop is grounded in established HCI laws:

| HCI Principle | System Application in SwiftDrop |
| :--- | :--- |
| **Fitts's Law** | Primary actions are large and positioned at natural cursor/thumb resting zones. Desktop/portal targets are `≥44×44px` (min `24×24px` WCAG 2.2 AA). Courier mobile CTAs sit in the **bottom 30% thumb arc** at `48–56px` height, elevated above OS gesture bars. |
| **Hick's Law** | Reduce choice paralysis via **progressive disclosure**. Booking uses a 3-step wizard (`Route → Parcel & Tariff → Confirm`). Dispatchers see **Exception Queues** first; secondary metadata lives in slide-over drawers or expandable rows. |
| **Doherty Threshold (<400ms)** | Micro-feedback occurs in **`≤100ms`** (tactile press, copy checkmark, toggle flip). Perceived latency is eliminated via optimistic UI updates, skeleton placeholders shaped to exact content geometry, and instant `:focus-visible` rings (`0ms`). |
| **Shneiderman's 8 Golden Rules** | Consistent terminology across all roles; keyboard shortcuts (`⌘K` command palette, `J`/`K` list navigation, `Esc` close); informative inline feedback; **Poka-Yoke** error prevention (hold-to-confirm or typed confirmation for destructive actions like revoking live API keys, cancelling parcels, or disabling zones) plus reversible Undo toasts where safe. |
| **Miller's Law (7±2)** | Sidebar and header navigation are capped at `5–7` top-level items per group. KPI strips show `3–4` metrics max. Stepper workflows use `3` clear stages. |
| **Norman's Signifiers & Feedback** | Every interactive element communicates affordance via border contrast (`3:1` minimum on inputs), cursor state, hover surface shift, and immediate status confirmation (`aria-live="polite"`). |
| **WCAG 2.2 AA / AAA** | Normal text `≥4.5:1` (`≥7:1` in Courier sunlight mode); UI borders/icons `≥3:1`; **Focus Not Obscured (2.4.11)** guarantees sticky headers/toasts never cover focused controls; mandatory `prefers-reduced-motion: reduce` instant state fallbacks. |

---

## 3. Color System & Role-Based Token Architecture

### 3.1 Neutral Ramp & Surface Hierarchy
Depth is achieved through **crisp 1px hairline borders + subtle surface tone steps** (and light-mode-only whisper shadows `0 1px 2px rgba(15,23,42,0.05)` on floating popovers/dialogs—never heavy drop shadows).

| Token | Tailwind Utility | Light Mode | Dark Mode | Semantic Usage |
| :--- | :--- | :--- | :--- | :--- |
| `--canvas` | `bg-canvas` | `#F8FAFC` | `#090B10` | Viewport background |
| `--surface` | `bg-surface` | `#FFFFFF` | `#11151E` | Cards, inputs, modals, primary panels |
| `--surface-subtle` | `bg-surface-subtle` | `#F1F5F9` | `#181D29` | Table headers, hover rows, secondary wells |
| `--surface-active` | `bg-surface-active` | `#E2E8F0` | `#222938` | Pressed states, selected rows, code chips |
| `--border` | `border-border` | `#E2E8F0` | `#1E2636` | Card outlines, section dividers |
| `--border-subtle` | `border-border-subtle` | `#F1F5F9` | `#161C28` | Inner table row dividers |
| `--border-strong` | `border-border-strong` | `#94A3B8` | `#475569` | Input/select/checkbox borders (`≥3:1` contrast) |
| `--text` | `text-foreground` | `#0F172A` | `#F8FAFC` | Primary headings, body, active values |
| `--text-muted` | `text-muted-foreground` | `#475569` | `#CBD5E1` | Secondary descriptions, table labels |
| `--text-subtle` | `text-subtle` | `#64748B` | `#94A3B8` | Placeholders, timestamps, tertiary metadata |
| `--chrome` | `bg-chrome` | `#0B1120` | `#05070B` | Ops sidebar, dark hero bands, code blocks |

### 3.2 Role-Scoped Accent Palettes (`[data-role="..."]`)
Every layout shell sets `data-role` on its root container so `--primary`, `--primary-hover`, `--primary-tint`, and `--ring` cascade automatically without per-component overrides:

| Role Preset | Primary (Light) | Primary (Dark) | Rationale & Psychological Fit |
| :--- | :--- | :--- | :--- |
| `PUBLIC` / `CUSTOMER` | `#2563EB` (Cobalt) | `#3B82F6` | High-trust consumer clarity; crisp against alabaster and dark slate. |
| `MERCHANT` | `#4F46E5` (Indigo) | `#6366F1` | Developer-platform authority (Stripe/Vercel lineage) for API keys & webhooks. |
| `DISPATCHER` | `#0284C7` (Telemetry Cyan) | `#38BDF8` | Radar & live-fleet precision; high legibility on dark-mode ops consoles. |
| `COURIER` | `#EA580C` (Safety Amber-Orange) | `#FB923C` | Maximum outdoor visibility & urgent thumb-zone CTA recognition. |
| `ADMIN` | `#1E293B` (Graphite Ink) + `#2563EB` action | `#F8FAFC` + `#3B82F6` | Austere governance; reserves bright color strictly for critical actions & alerts. |

### 3.3 Parcel Lifecycle & System Status Semantics
Status badges **always pair a semantic dot or 14px Lucide icon + crisp label + subtle tinted background** (never color alone):

| Status / State | Tone | Light (`text` / `bg` / `border`) | Dark (`text` / `bg` / `border`) | Icon |
| :--- | :--- | :--- | :--- | :--- |
| `BOOKED`, `PENDING` | Neutral | `#334155` / `#F1F5F9` / `#CBD5E1` | `#CBD5E1` / `#1E293B` / `#334155` | `Package` |
| `ASSIGNED`, `PICKED_UP` | Info | `#0369A1` / `#E0F2FE` / `#BAE6FD` | `#7DD3FC` / `#0C4A6E` / `#0369A1` | `UserCheck` |
| `IN_TRANSIT`, `OUT_FOR_DELIVERY` | Active | `#1D4ED8` / `#DBEAFE` / `#93C5FD` | `#93C5FD` / `#1E3A8A` / `#2563EB` | `Truck` (+ live radar ring if SSE active) |
| `DELIVERED`, `APPROVED`, `ACTIVE` | Success | `#047857` / `#D1FAE5` / `#6EE7B7` | `#6EE7B7` / `#064E3B` / `#059669` | `CheckCircle2` |
| `ATTEMPT_FAILED`, `DELAYED`, `NEEDS_ATTENTION` | Warning | `#B45309` / `#FEF3C7` / `#FCD34D` | `#FCD34D` / `#78350F` / `#D97706` | `AlertTriangle` |
| `CANCELLED`, `FAILED`, `SUSPENDED`, `REVOKED` | Danger | `#B91C1C` / `#FEE2E2` / `#FCA5A5` | `#FCA5A5` / `#7F1D1D` / `#DC2626` | `XCircle` |

---

## 4. Typography, Spacing & Elevation Scale

### 4.1 Type Scale & Hierarchy
- **Max 2 font families per screen** (`Space Grotesk` for hero/page display, `Inter` for all UI/body, `JetBrains Mono` strictly for data codes).
- **Weights:** `400` (Regular), `500` (Medium), `600` (SemiBold). Never `700–900` heavy blocks or italic emphasis.
- **Hierarchy via size + ink contrast**, not heavy weights.
- **Body floor:** `16px` (`1rem`) on public/customer/courier; `14px` (`0.875rem`) allowed inside dense Dispatcher/Admin data tables (never below `12px` anywhere).

### 4.2 4px Spatial Grid & Nested Radii
- Every margin, padding, gap, and control height is a multiple of `4px` (`4, 8, 12, 16, 20, 24, 32, 40, 48, 64`).
- **Density Presets:**
  - *Spacious (Landing / Auth / Tracking Hero):* `24px–32px` card padding, `48px–64px` section gaps.
  - *Standard (Customer / Merchant Portal):* `20px` card padding, `16px–24px` grid gaps.
  - *Dense (Ops Console / Tables):* `12px–16px` panel padding, `40px` compact table rows, `240px` sidebar width.
  - *Field Touch (Courier PWA):* `16px` edge gutters, `12px` card gaps, `48px–56px` primary action bars.
- **Nested Radius Formula:** `innerRadius = max(4px, outerRadius - padding)`.
  - Dialogs/Drawers: `16px` (`--radius-lg`)
  - Cards/Tables/Popovers: `12px` (`--radius-md`)
  - Buttons/Inputs/Selects/Toasts: `8px` (`--radius-sm`)
  - Badges/Tooltips/Keycaps: `4px` (`--radius-xs`)

---

## 5. Non-Delayed Motion, Micro-Interactions, Brand Identity & Vector Visual System

### 5.1 Motion Physics & Performance Contract
Motion in SwiftDrop is **functional, tactile, and instantaneous**—never sluggish or decorative:
- **Zero-delay feedback (`≤100ms`):** Button hover lift (`-1px` via `.tp-press`) and tactile press (`scale(0.98)` over `80ms`), card hover lift (`-2px` + `--border-strong` via `.tp-card-interactive`), CTA arrow glide (`group-hover:translate-x-0.5`), checkbox tick draw (`stroke-dashoffset` `120ms`), copy-to-clipboard icon morph (`120ms`).
- **Snap-in transitions (`150ms–220ms`):** Dropdowns, popovers, and tooltips scale from `0.97` to `1` + `opacity: 0 → 1` along `cubic-bezier(0.22, 1, 0.36, 1)` originating from the trigger anchor.
- **Asymmetric exits (`120ms`):** Closing modals/menus is faster than opening (`cubic-bezier(0.4, 0, 1, 1)`), keeping the UI feeling weightless.
- **Image Stage Crossfades (`300ms`):** Stacked photography layers transition smoothly with `scale-105 opacity-0 → scale-100 opacity-100` (`transition-[opacity,transform] duration-300`), with `alt` text scoped strictly to the active frame.
- **Live Telemetry Micro-Interactions:**
  - *Active Transit Radar Ring:* Single subtle `1.8s` expanding ring (`.tp-radar-ring`) on the *current* active milestone node only when an SSE stream is live—never on static badges.
  - *Animated Route Vector:* Public & Private Tracking hero renders a crisp SVG origin-to-destination arc with animated dashed progress (`.tp-route-dash`) synced to parcel completion percentage.
  - *Drag-and-Drop Magnetic Snap:* Dispatcher assignment targets highlight with a `2px` dashed `--primary` border and `scale(1.01)` lift on drag-over, snapping cleanly on drop with an optimistic sync spinner → checkmark.
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables all transforms/keyframes while preserving instant opacity/state swaps.

### 5.2 Brand Logo ("S + Drop" Monogram) & Placement Governance
- **Geometry (`web/public/swiftdrop-logo.svg` & `<SwiftDropLogoMark />`):** A crisp two-plane geometric monogram inside a `32×32` viewBox on `--chrome` (`#0B1120` / `#05070B`):
  1. Upper forward-slanted aerodynamic wing in `text-chrome-accent` (`#38BDF8`), representing speed and directional transit.
  2. Lower precision parcel-drop base in `fill-chrome-foreground` (`#F8FAFC`), completing a negative-space **"S"** and drop point.
  - *Cross-Role Contrast Invariant:* Because `<SwiftDropLogoMark />` uses `text-chrome-accent` (`#38BDF8`) rather than role-scoped `--primary`, it maintains `>7:1` two-tone legibility across all 6 roles (including `ADMIN`) in both Light and Dark themes.
- **Required Placements:**
  - HTML `<head>` `icon` and `apple-touch-icon` (`/swiftdrop-logo.svg`)
  - All primary brand headers (`LandingPage`, `DesignSystemPage`, `PortalLayout`, `OpsLayout`, `AdminShell`, `DashboardLayout`, `LoginPage`, `RegisterPage`, `ForgotPasswordPage`)
  - Printable customer/merchant receipts (`BookingPage` `booking-receipt` modal header)
- **Prohibited Placements:** Never force the brand logo into dense data tables, KPI stat cards, form inputs, or domain content icons (use Lucide `<Package />` for generic parcel metadata).

### 5.3 Animated Brand Loader & Page Transitions (`<SwiftDropLoader />`)
- **Visual:** Centered `56×56px` `--chrome` emblem container with animated S + Drop planes (`.tp-logo-wing`, `.tp-logo-drop`), `SwiftDrop` wordmark (`font-display`), and an indeterminate `--primary` progress hairline (`.tp-loader-bar`).
- **Usage Moments:**
  1. **Initial App Boot (`550ms`):** `<RouteTransitionSplash />` in `App.tsx` displays the animated overlay before revealing the landing page or initial route.
  2. **Session Restoration & Role Gates:** `ProtectedRoute` (`isRestoringSession`) and `MerchantSessionGate` render full-screen `<SwiftDropLoader />` with accessible `role="status"` announcements.
  3. **Route Transitions (`280ms`):** Navigating to a new route triggers a brief, non-blocking overlay fade (`pointer-events-none` on exit). Skipped automatically when `prefers-reduced-motion: reduce` is active.

### 5.4 Interactive Background Canvas & Vector Visual System
- **5-Layer `<TransitNetworkCanvas />` (Hero Background):**
  1. *Interactive Dot Grid:* `30px` high-DPI dot matrix illuminating and scaling in `--primary` within a `145px` pointer radius.
  2. *Eased Bezier Dispatch Lanes:* 6 curved corridors linking regional hubs (`CMB`, `NEG`, `GAL`, `KDY`, `TRN`, `MTR`) with `easeInOutQuad` parcel packets and directional trails.
  3. *Geometric Hub Markers:* `10px` diamond sorting nodes with mono hub tags (`≥768px`).
  4. *Scroll Parallax:* Passive scroll Y-offset (`scrollY * 0.08`, capped at `48px`).
  5. *Arrival Radar Ripples:* Expanding concentric rings and fleeting mono route pings (`CMB → NEG`) on packet arrival.
  - *HCI Calm-Zone Masking:* An elliptical attenuation mask lowers canvas opacity (`0.2`) directly behind the centered hero copy and search bar so text contrast stays crisp, rising to `1.0` in the peripheral field. Theme-reactive via `MutationObserver`, capped at `dpr: 2`, pauses when `document.hidden`, static single frame under `prefers-reduced-motion`.
- **Directional Image Scrims & White-Text Overlay Invariant:**
  - `.tp-photo-scrim` (bottom-up dark gradient), `.tp-chrome-scrim` (horizontal `--chrome` mask), and `.tp-surface-scrim` (horizontal `--surface` mask) ensure foreground readability over embedded photography.
  - **All text placed directly over photography** (hero stage captions, scroll-story overlays) **must use `text-chrome-foreground` (`#F8FAFC`) and `text-chrome-accent` (`#38BDF8`)** so it remains crisp white in both Light and Dark themes.
- **Vector Components (`web/src/shared/components/vectors/TransitVectors.tsx`):**
  1. **Hero Route Vector (`<RouteHeroGraphic />`):** Interactive cartographic grid with origin pin, hub nodes, animated parcel marker, and `ROUTE {pct}%` telemetry callout.
  2. **Empty-State Vectors (`<EmptyStateVector variant="..." />`):** `no-parcels`, `no-webhooks`, `no-route-match`, `no-failed-deliveries`.
  3. **Courier POD Camera Reticle & Signature Pad Baseline:** Geometric corner-bracket viewfinder and dashed sign-here guide.

### 5.5 Photography Cadence & HCI Placement Policy
SwiftDrop uses **matching, domain-authentic photography as often as possible** wherever it reinforces trust, spatial context, or stage clarity—**without ever crossing UX or HCI boundaries**:

- **High-Value Placements (Use Matching Photography):**
  - **Landing Page (`/`):** Stage-synced crossfading hero showcase (`/customer-parcel-hero.jpg`, `/feature-smart-sorting.jpg`, `/feature-courier-fleet.jpg`, `/feature-proof-delivery.jpg`), scroll-driven 3-step sticky frame, and ambient scrim-masked Merchant/Coverage bands (`/merchant-fulfillment-hero.jpg`, `/feature-courier-fleet.jpg`).
  - **Authentication & Onboarding (`/auth/login`, `/auth/register`, `/auth/forgot-password`):** Split-screen or ambient-masked logistics photography (`/login-bg.jpg`, `/courier-delivery-hero.jpg`) keeping form inputs completely unobstructed.
  - **Customer & Merchant Portals (`/dashboard`, `/portal/book`, `/portal/merchants/apply`):** Contextual portal banners matching the user's role (`/customer-parcel-hero.jpg`, `/merchant-fulfillment-hero.jpg`) using `.tp-chrome-scrim` or `.tp-surface-scrim` so headers and CTAs stay crisp.
  - **Proof of Delivery & Parcel Inspection (`/portal/tracking`, `ProofPhotoPreview`, `ShipmentJourneyDialog`):** Authentic captured parcel delivery photos framed cleanly in `4:3` / `16:9` containers.
- **Strict HCI & UX Borders (Where Photography Is Prohibited):**
  - **Dense Ops Data Grids & Dispatch Queues (`/ops/dispatch`, `/ops/shipments`, `/ops/failed-deliveries`, `/ops/audit`):** Never inject decorative photos into table rows or queue headers; operators rely on rapid scanning, `tabular-nums`, and status badges (Hick's Law).
  - **Courier Field Action Surfaces (`/courier/dashboard`):** Under direct sunlight (`≥7:1` contrast) and one-handed thumb-zone operation, keep stop cards purely typographic and high-contrast; photography is reserved strictly for the POD camera capture/preview modal.
  - **Non-Negotiable Technical Guardrails:** Every image container must declare explicit dimensions or aspect ratio (`object-cover`) for `0.00` CLS; overlaid text must sit on `.tp-photo-scrim` / `.tp-chrome-scrim` with `text-chrome-foreground` (`#F8FAFC`); stacked crossfade images must expose `alt` text only on the active frame.

---

## 6. Complete Coverage: Roles, Windows & Mechanisms

Every route and window in SwiftDrop is mapped below with its layout, primary moment, key elements, and interaction flows.

### 6.1 `PUBLIC` Role (Unauthenticated & Shared Entry)

| Window / Route | Layout & Primary Moment | Key Elements & Mechanisms |
| :--- | :--- | :--- |
| **Landing Page** (`/`) | **Wide Minimalist Centered Layout (`max-w-screen-2xl`):** Floating `rounded-full` pill navbar (`sticky top-4`, solid `bg-surface`—never `/95` opacity on hex tokens) that auto-hides on scroll down or 3s idle away from top, reveals on scroll up or `focus-within`, and pairs with a feathered top-edge blur (`.tp-top-nav-blur`). **Centered Hero** over `<TransitNetworkCanvas />`: 6-word `h1`, 1-line subtitle, pill tracking search bar (`.tp-input-bare` so only the outer pill shows `:focus-visible`), `Book a pickup` pill CTA, and a wide 12-column living showcase (stage-synced crossfading photography with white `text-chrome-foreground` `.tp-photo-scrim` captions + `<RouteHeroGraphic />`). Below fold: **Scroll-driven 3-step story** (`IntersectionObserver` + sticky crossfading photo frame with white overlay), **Wide dual strip** (Island-wide delivery cities + Merchant scale card with `.tp-surface-scrim`/`.tp-chrome-scrim`), and minimal footer. | 100% shadcn/ui primitives; zero developer JSON/postal-prefix bloat on public view; `Book a pickup`, `Track`, `Sign in`, `Apply as a merchant`, Light/Dark toggle. |
| **Public Tracking** (`/track`, `/track/:trackingNumber`) | **Single-Column Telemetry Card + Route Vector:** Top search bar (`Cmd+K` / focusable) → Summary header card (Tracking ID in mono + Copy button, Status Badge, Origin/Dest **cities only — PII masked**, ETA) → Interactive SVG/Map route progress → Vertical `MilestoneRail` with live SSE indicator dot. | **Privacy Invariant:** Full street addresses, recipient phone numbers, and private notes are strictly omitted. SSE reconnect banner on drop. |
| **Sign In** (`/auth/login`) | **Centered Split Auth Card (max-w-md):** Clean surface card on subtle cartographic grid backdrop. Email + Password (with show/hide toggle), `Forgot password?` link, `Sign in` primary button, `Create account` link. | Inline field validation on blur/submit; `401` invalid credentials banner with `role="alert"`; loading state locks inputs. |
| **Create Account** (`/auth/register`) | **Centered Auth Card:** Full name, Email, Phone, Password (with live strength meter), Confirm Password, Role default (`CUSTOMER`), Submit CTA. | Real-time password rules checklist; duplicate email `409` inline error with direct `Sign in instead` link. |
| **Forgot Password** (`/auth/forgot-password`) | **2-State Recovery Card:** Email input → Submitted confirmation state with `Resend` cooldown timer (`tabular-nums`) and `Back to sign in`. | Prevents email enumeration (neutral confirmation message). |

### 6.2 `CUSTOMER` Role (Portal Shell + AI Assistant)

| Window / Route | Layout & Primary Moment | Key Elements & Mechanisms |
| :--- | :--- | :--- |
| **Customer Home** (`/dashboard`) | **Portal Header + Asymmetric Grid:** Top: 3 KPI cards (Active parcels, Delivered, Needs attention — varied visual weight). Main: Recent Parcels table (`Tracking ID`, `Status`, `Recipient · City`, `Booked`, `Details` action) + Quick Book CTA. Floating/Docked **AI Assistant Drawer** trigger. | Clicking `Details` opens `CustomerParcelDetailDialog` (full milestones, addresses, `ProofPhotoPreview`, Cancel parcel hold-to-confirm when `BOOKED`). |
| **Book a Parcel** (`/portal/book`) | **3-Step Wizard (`Stepper`):** Step 1: Pickup & Dropoff (`LocationPicker` interactive map + address + postal code). Step 2: Parcel Details & Zone (`BookingZone` auto-matched zone + weight/dimensions + live LKR tariff breakdown). Step 3: Review & Confirm (`Idempotency-Key` header, instant receipt with tracking number + `Track now` CTA). | Preserves form state across steps; disables `Confirm` during in-flight request to prevent double-booking; handles `400/422` zone-out-of-service gracefully. |
| **My Parcel Tracking** (`/portal/tracking`, `/portal/tracking/:id`) | **Master-Detail or Focused Private View:** Same precision layout as Public Tracking, unlocked with full street addresses, recipient phone, handling instructions, `ProofPhotoPreview` lightbox, and `Cancel parcel` action (if eligible). | Live SSE updates morph status badge & append milestone row smoothly without page reload. |
| **Merchant Application** (`/portal/merchants/apply`) | **Focused Application Card / Status Tracker:** Business name, registration/tax ID, contact email, webhook URL (optional). If already applied, renders live status stepper (`PENDING` → `APPROVED` / `REJECTED` with admin reason). | Auto-checks `/merchants/me` on window focus; seamless transition CTA when `APPROVED`. |
| **Notifications** (`/notifications`) | **Chronological Feed:** Filter tabs (`All`, `Unread`), `Mark all as read` button, notification rows with unread indicator dot, relative timestamp (`tabular-nums`), and deep-link to parcel/order. | Synced in real time with header `NotificationBell` via `NotificationContext` SSE stream. |

### 6.3 `MERCHANT` Role (Developer & High-Volume Operations)

| Window / Route | Layout & Primary Moment | Key Elements & Mechanisms |
| :--- | :--- | :--- |
| **Merchant Home** (`/dashboard`) | **Portal Header + `MerchantProfileBanner` + KPI Strip + Recent Orders Table:** Displays merchant verification badge, order volume KPIs, recent orders table with `OrderDetailDialog`, and AI Assistant drawer. | Quick links to Bulk Import, API Keys, Webhooks, and API Docs. |
| **Orders & Bulk Import** (`/portal/merchants/orders`) | **Orders Data Table + `MerchantOrderImport` Drawer/Panel:** Filterable/searchable orders table + CSV/JSON drag-and-drop import zone with pre-submit validation preview table (highlights invalid rows before commit) and batch progress bar. | Row-level error download; instant refresh on import completion. |
| **API Keys** (`/portal/merchants/api-keys`) | **Stripe-Style Key Ledger:** List of keys (`Label`, `Prefix`, `Environment` Test/Live badge, `Created`, `Last Used`, `Status`). `Create API Key` modal uses **Reveal-Once** pattern with prominent copy button + security warning. | `Revoke` requires typed/confirmed modal (`Poka-Yoke`) to prevent breaking production integrations. |
| **Webhooks** (`/portal/merchants/webhooks`) | **Endpoint Config + Delivery Logs Inspector:** Create/Edit endpoint URL + categorized event subscription checkboxes; `whsec_` signing secret with Reveal/Copy toggle; live delivery log stream (HTTP status badge, latency `ms`, expandable JSON payload/response viewer, `Retry` button). | Failed endpoints (>24h errors) surface a clear warning banner with Pause/Test Ping action. |
| **API Docs** (`/portal/merchants/docs`) | **2-Column Interactive Reference:** Left: endpoint TOC; Right: auth headers, request/response schemas, copyable `curl` / JS / Go snippets. | Syntax-highlighted mono blocks on `--chrome` dark surface. |

### 6.4 `COURIER` Role (Mobile-First Field PWA)

| Window / Route | Layout & Primary Moment | Key Elements & Mechanisms |
| :--- | :--- | :--- |
| **Courier Task Workspace** (`/courier/dashboard`) | **Single-Column Thumb-Zone Shell (`max-w-lg`):** Sticky top bar (Shift status selector `ON_DUTY` / `ON_BREAK` / `OFF_DUTY`, offline/online sync pill, task count). Scrollable Stop Cards with high-contrast (`≥7:1`) recipient name, street address, handling instructions badge, and attempt count. **Bottom-anchored sticky action bar** for active stop or batch pickup. | **One-Handed Ergonomics:** All primary actions (`Navigate`, `Call`, `Complete Delivery`, `Report Failure`) are `≥48px` tall in the bottom thumb arc. |
| **POD Photo Capture** (Modal / Sheet) | **Full-Screen Viewfinder Sheet:** Live `<video>` stream with geometric corner-bracket reticle, torch/camera switch if available, single-tap shutter button in bottom thumb zone, instant preview with `Retake` / `Use Photo` (auto-compressed & cached if offline). | Falls back cleanly to file/camera input if `MediaDevices` permission is denied, with clear permission recovery instructions. |
| **POD Signature Pad** (Modal / Sheet) | **Wide Touch Canvas Sheet:** Smooth-stroke `<canvas>` with dashed baseline, recipient name input, `Clear` (muted outline, left) and `Accept & Deliver` (`--primary`, right) in bottom thumb zone. | Supports mouse, touch, and stylus (`PointerEvent`); disables `Accept` until stroke is non-empty. |
| **Report Failure** (Modal / Sheet) | **Quick-Tap Reason Selector:** 7 large radio/tile buttons (`RECIPIENT_UNAVAILABLE`, `ACCESS_RESTRICTED`, etc.), optional notes & photo, `Submit Failure` danger/warning CTA. | Prevents accidental tap-through; updates stop status optimistically. |
| **Attempt History** (`AttemptHistoryModal`) | **Timeline Sheet:** Chronological list of prior delivery attempts, failure reason codes, notes, and timestamps. | Handles `404` (no prior attempts) with a calm empty state. |

### 6.5 `DISPATCHER` & `ADMIN` Roles (`/ops/*` Command Workspace)

Shared **`OpsLayout`**: Persistent `240px` dark `--chrome` sidebar (collapsible to `64px` icon rail on tablet, slide-over drawer on mobile), role-filtered navigation (`Operations` group for `DISPATCHER` + `ADMIN`; `Administration` group for `ADMIN` only), top utility bar (breadcrumb, global `⌘K` search trigger, `NotificationBell`, `ThemeToggle` Light/Dark, user menu).

| Window / Route | Role | Layout & Primary Moment | Key Elements & Mechanisms |
| :--- | :--- | :--- | :--- |
| **Dispatch Board** (`/ops/dispatch`) | `DISPATCHER`, `ADMIN` | **Synchronized Split-Pane Command Center:** Zone selector bar + auto-poll indicator (`30s` countdown + manual refresh). Left/Main: **Waiting Parcels Queue** (sorted by SLA/age). Right: **Available Couriers Capacity Panel** (shift badge, active load bar `3/10`, zone match). | `AssignParcelModal` & `UnassignParcelModal` with eligibility guard (`whyNot()` inline explanation for off-shift/full couriers). Optimistic `409` stale-conflict handler prompts refresh. |
| **All Shipments** (`/ops/shipments`) | `DISPATCHER`, `ADMIN` | **Dense Filterable Ledger:** Multi-facet filter bar (status, zone, date range, tracking/recipient search) + paginated data table. | Clicking any row opens `ShipmentJourneyDialog` (full immutable state history + courier + POD). |
| **Fleet** (`/ops/couriers`, `/ops/couriers/:id`) | `DISPATCHER`, `ADMIN` | **Courier Directory + Detail View:** Filterable courier table (shift, load, vehicle, zone) + `AddCourierModal`. Detail page shows courier profile, capacity gauge, and active assigned parcels. | Inline shift/status indicators; zero-jitter `tabular-nums` load counts. |
| **Failed Deliveries** (`/ops/failed-deliveries`) | `DISPATCHER`, `ADMIN` | **Exception Queue (Priority-First):** Highlighted failed-attempt parcels with failure reason badge, attempt count, and direct `Schedule Retry` / `Reassign` / `View History` (`AttemptHistoryModal`) row actions. | Surfaces SLA-critical exceptions immediately at top. |
| **Reports** (`/ops/reports`) | `DISPATCHER`, `ADMIN` | **Analytics Canvas:** Date-range picker + asymmetric KPI row (Total Delivered, Success Rate %, Avg Transit Time) + **1 primary chart** (Deliveries per day stacked/grouped bar or trend line) + secondary zone breakdown table + CSV export. | Color-blind-safe chart palette; muted mono axis labels; never rainbow bars. |
| **Operational Tracking** (`/ops/tracking`) | `DISPATCHER`, `ADMIN` | **Instant Lookup Console:** Focused tracking-number search bar → full unmasked operational timeline, assigned courier, zone, and POD viewer. | Supports `Enter` submit and URL query deep-linking. |
| **Merchants** (`/ops/merchants`, `/ops/merchants/:id`) | `ADMIN` | **Governance Queue + Detail Page:** Filterable merchant list (`MerchantStatusBadge`: `PENDING`, `APPROVED`, `SUSPENDED`, `REJECTED`, `DISABLED`). Detail page exposes `MerchantActionDialog` (Approve, Reject, Suspend, Reinstate, Disable with mandatory reason for negative actions). | `409` conflict detection if another admin acted concurrently. |
| **Users & Roles** (`/ops/users`) | `ADMIN` | **Identity Directory:** Search by email/name, filter by role, inline role-change & suspend/activate confirmation modals. | Self-demotion / self-suspension guardrails. |
| **Delivery Zones** (`/ops/zones`) | `ADMIN` | **Zone Grid/Table:** Zone name, code, postal prefix chips, active status toggle (`ZoneStatusModal`), `ZoneFormModal` (Create/Edit with prefix validation). | Disabling an active zone requires explicit confirmation warning about active routing. |
| **Pricing Rules** (`/ops/pricing`) | `ADMIN` | **Zone-to-Zone Tariff Matrix:** Origin → Destination zone pairs, base fee + per-kg rate in `LKR` (integer minor units formatted cleanly), `PricingRuleFormModal`, `DeactivateRuleModal`. | Prevents duplicate active rules for the same route/tier. |
| **System Settings** (`/ops/settings`) | `ADMIN` | **Runtime Config Editor:** Grouped key-value settings with type-aware inputs (switches, numbers, strings), inline validation, and sticky `Save changes` / `Discard` bar when dirty. | Shows last-modified timestamp and actor. |
| **Audit Log** (`/ops/audit`) | `ADMIN` | **Immutable Read-Only Ledger:** Timestamp (`tabular-nums`), Actor, Action (humanized + raw code), Target Resource, Metadata JSON expandable drawer. | Filterable by actor, action, and date range; zero edit/delete controls. |

### 6.6 Cross-Cutting Global Components
- **AI Delivery Assistant (`AssistantChat`):** Docked right-hand drawer (`400px` desktop, full-screen sheet mobile) triggered from Customer/Merchant portal. Features **active context scope pills** (e.g., `Parcel: SD-94821`), role-tailored prompt starter chips, streaming token output with **Stop Generation** button, inline structured **Parcel/Fee Preview Cards**, superscript citations (`[1]`), and inline **Retry** on timeout/error.
- **Notification Bell (`NotificationBell`):** Header trigger with live unread count badge (`tabular-nums`), popover feed of recent SSE events, `Mark all read`, and `View all notifications` link.
- **Location Picker (`LocationPicker`):** Unified address search + interactive map pin + lat/lng readout + manual fallback.
- **Toast Stack (`Toaster` via `sonner`):** Bottom-right desktop / top-center mobile; `8px` radius, semantic left accent bar, auto-dismiss `4s` (errors persist until dismissed), optional `Undo` button.

---

## 7. Exhaustive Component & Element State Matrix

Every interactive element in `@/shared/components/ui/` and feature views **must** implement all applicable states below:

### 7.1 Buttons (`primary`, `secondary`, `outline`, `ghost`, `destructive`, `link`, `icon`)
- **Default:** Crisp fill or `1px` `--border-strong` outline, `8px` radius, `14px` medium text (`whitespace-nowrap`).
- **Hover (`@media (hover: hover)`):** Subtle tone step (`--primary-hover` or `--surface-subtle`), `150ms` `transition-[background-color,border-color,color]`.
- **Active / Pressed:** `transform: scale(0.98)` over `80ms`.
- **Focus-Visible:** `0ms` instant `2px` `--ring` outline with `2px` offset (`outline-offset: 2px`).
- **Disabled:** `opacity: 0.45`, `cursor: not-allowed`, pointer-events intact for tooltip explanation if needed, `scale(1)` locked.
- **Loading / Pending:** Inline `16px` spinner replaces leading icon (preserving button width to prevent layout shift), `aria-busy="true"`, label optionally shifts (`Saving…`).
- **Success Confirm (micro-feedback):** Brief `1200ms` green checkmark swap for copy/save actions before returning to default.

### 7.2 Form Controls (`Input`, `Textarea`, `Select`, `NativeSelect`, `Checkbox`, `Switch`)
- **Default:** `--surface` fill, `1px` `--border-strong` (`≥3:1` contrast), `8px` radius, `40px` height (`48px` in Courier PWA).
- **Hover:** Border darkens one step toward `--text`.
- **Focus-Visible:** `2px` `--ring` border/ring, zero blur glow. For compound pill search bars (`<form className="rounded-full focus-within:ring-2 ...">`), apply `.tp-input-bare` to the inner `<Input>` so only the outer pill renders a single unified focus ring.
- **Filled:** `--text` primary ink; mono font for tracking/postal/currency/API keys.
- **Invalid / Error:** `--danger` border + inline `FieldError` below (`role="alert"`, `aria-invalid="true"`, `aria-describedby` linked).
- **Disabled / Read-Only:** `--surface-subtle` fill, `--text-subtle` ink, `cursor-not-allowed` (disabled) or `cursor-default` (read-only).

### 7.3 Data Tables, Lists & Cards
- **Loading:** Geometry-matched `Skeleton` rows (pulsing softly at `1.8s` opacity `0.4 ↔ 0.7`, disabled under `prefers-reduced-motion`).
- **Empty (Zero-Data):** Centered `<EmptyStateVector />` + concise title + 1-sentence guidance + primary action button.
- **Filtered-Empty:** `<EmptyStateVector variant="no-route-match" />` + `Clear filters` button.
- **Populated:** Crisp `1px` `--border-subtle` row dividers, right-aligned `tabular-nums` numbers, `16px` aligned icons.
- **Row Hover / Selected:** `--surface-subtle` on hover; `--primary-tint` + `2px` left `--primary` inset bar on selection.
- **Error:** Inline `Banner` (`tone="danger"`) with exact error message + `Retry` button—never a blank table.

### 7.4 Overlays (`Dialog`, `Drawer/Sheet`, `Popover`, `Tooltip`)
- **Entering / Exiting:** Backdrop `opacity: 0 → 1` (`150ms`); panel `scale(0.97) translateY(4px) → scale(1) translateY(0)` (`200ms` enter, `120ms` exit).
- **Focus Trap & Return:** Focus moves inside on open, traps `Tab`, closes on `Esc` (unless `busy=true` during destructive commit), returns focus to trigger on close.
- **Stale Conflict (`409`):** Inline warning banner inside modal explaining concurrent modification + `Reload latest` button.

### 7.5 Real-Time SSE & Connectivity States
- **Connected (Live):** Quiet `8px` emerald dot + `Live` label in tracking/dispatch header.
- **Reconnecting:** Amber dot + `Reconnecting…` (`aria-live="polite"`).
- **Offline / Disconnected:** Crimson/Amber banner (`Connection lost — showing last synced state`) + manual `Reconnect` button; Courier PWA queues POD locally and shows `Pending sync (N)` pill.

---

## 8. Implementation Governance & Verification Checklist

1. **Token-Only Styling:** All colors, fonts, radii, and transitions consume CSS variables from `src/index.css` and `tailwind.config.js`. Zero raw hex codes or arbitrary brackets (`bg-[#...]`) in feature code.
2. **Primitive Substrate:** All UI elements compose from `@/shared/components/ui/`.
3. **Automated Enforcement:** Every change must pass `npm run lint:ui`, `tsc --noEmit`, and `npm run build` with zero warnings.
4. **Screen Verification Matrix:** Before shipping any refactored view, verify at `1440×900` (desktop), `768×1024` (tablet), and `390×844` (mobile) in **both Light and Dark modes**, plus keyboard-only Tab traversal and `prefers-reduced-motion: reduce`.
