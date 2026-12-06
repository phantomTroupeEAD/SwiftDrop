# SwiftDrop Courier Services — Customer & Merchant Policies, Portal Guide & Operating Standards

> **Document Type:** Authoritative Customer & Merchant Knowledge Base  
> **Applicability:** Public visitors, Customer accounts, Merchant accounts, and the SwiftDrop AI Assistant  
> **Effective Date:** 2026-01-01 | **Status:** Active Production Baseline

---

## 1. Parcel Dimension & Packaging Standards

1. **Weight Limitations:**
   - **Minimum Billable Weight:** **0.1 kg** (100 grams).
   - **Maximum Allowable Gross Weight:** **30.0 kg** per standard portal booking (`0.01 kg` to `30.0 kg` in the booking and merchant order forms; consignments up to **50.0 kg** require splitting into separate parcels or dedicated freight arrangements).
2. **Dimension Constraints:**
   - **Maximum Single Dimension (Length, Width, or Height):** **150.0 cm** (`0.01–150 cm` in customer booking; `1–150 cm` in merchant single-order creation).
   - **Maximum Parcel Girth:** **300.0 cm** ($\text{Length} + 2 \times (\text{Width} + \text{Height}) \le 300.0\text{ cm}$).
   - **Minimum Parcel Dimensions:** **10.0 cm $\times$ 10.0 cm $\times$ 1.0 cm** (ensures shipping label attachment surface).
   - **Volumetric Weight Formula:**
     $$\text{Volumetric Weight (kg)} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{5000}$$
     The volumetric divisor is standardized across all domestic routes at **5000 $\text{cm}^3/\text{kg}$**.
   - **Chargeable / Billable Weight:**
     $$\text{Billable Weight} = \max(\text{Actual Gross Weight (kg)}, \text{Volumetric Weight (kg)})$$
     Billing is assessed on the higher of the actual gross scale weight and the cubic volumetric weight.
3. **Packaging Requirements:**
   - **Outer Enclosure:** All shipments must be packed in rigid, double-wall corrugated cardboard cartons or heavy-duty tear-resistant courier poly mailers.
   - **Fragile Consignments:** Glassware, ceramics, precision electronics, and optical devices must feature a minimum of **5.0 cm of bubble wrap cushioning** on all six sides, internal cardboard partitions, and prominent **"FRAGILE"** handling labels.
   - **Liquids & Gels:** Must be double-sealed inside leakproof polyethylene bags, placed upright, and enclosed in an absorbent secondary container capable of containing the entire liquid volume during transit.
   - **Sealing:** Boxes must be securely sealed using heavy-duty polymer packing tape (minimum 48 mm width) in an "H-tape" configuration across all center and edge seams.

---

## 2. Prohibited & Restricted Commodities

The following items are strictly **prohibited** from carriage, sortation, or storage across the SwiftDrop network. Any prohibited consignment detected during intake or hub sortation will be quarantined immediately and reported to civil enforcement authorities:

- **Hazardous Materials:** Corrosives (acids, battery fluid), flammable liquids and gases (gasoline, lighter fluid, aerosol sprays), toxic chemicals, infectious biological agents, and radioactive substances.
- **Batteries:** Loose, unpackaged lithium-ion batteries or standalone power banks exceeding 100Wh without certified UN38.3 test documentation and a certified dangerous goods declaration.
- **Controlled Substances:** Narcotics, illegal pharmaceuticals, unauthorized prescription drugs, and synthetic stimulants.
- **Living Organisms:** Live animals, birds, reptiles, fish, insects, plants, seeds, and active microbiological cultures.
- **Perishable Cargo:** Unsealed, unrefrigerated raw foodstuffs, fresh meat, dairy products, and seafood susceptible to spoilage.
- **Weapons & Explosives:** Firearms, firearm replicas, ammunition, fireworks, gunpowder, flares, tactical knives, and martial arts weaponry.
- **Currency & Bullion:** Physical cash (banknotes, coinage), gold/silver bullion, loose precious gems, bearer bonds, and negotiable financial instruments.

---

## 3. Pricing Rules, Tariffs & Cash on Delivery (COD)

1. **Currency & Display Format:**
   - **Official Currency:** **Sri Lankan Rupee (LKR)**.
   - Customer-facing quotes are formatted in clean integer Sri Lankan Rupees (e.g., `LKR 1,595` or `Rs. 1,595`) without fractional cents.
2. **Service Level Multipliers:**
   - **`STANDARD` (1.0x Multiplier):** Standard domestic ground network delivery (2–3 business days).
   - **`EXPRESS` (1.5x Multiplier):** Priority sortation and next-business-day expedited linehaul dispatch.
   - **`SAME_DAY` (2.0x Multiplier):** Intra-zone direct dispatch within 6 hours (for eligible metro bookings placed before 12:00 PM).
3. **Baseline Tariff Schedule:**
   - Total delivery fee is computed by adding the Zone Base Fee (first 1.0 kg) to additional weight surcharges ($\max(0, \lceil \text{Billable Weight} - 1.0 \rceil) \times \text{PerKgRate}$), then applying the service level multiplier:
   | Zone Classification | Zone Route Pair | Base Fee (First 1 kg) | Additional Rate (Per Additional kg) |
   | :--- | :--- | :--- | :--- |
   | **Intra-Zone Metro** | Metro $\rightarrow$ Metro (`ZONE_COLOMBO_METRO`) | **LKR 350** | **LKR 80** |
   | **Inter-Zone Western** | Metro $\rightarrow$ Greater Western (`ZONE_GREATER_WESTERN`) | **LKR 450** | **LKR 100** |
   | **Long Haul** | Metro $\rightarrow$ Outstation (`ZONE_OUTSTATION`) | **LKR 650** | **LKR 150** |
   | **Cross-Province** | Outstation $\rightarrow$ Outstation | **LKR 750** | **LKR 180** |
4. **Quote Expiration & Price Lock Guarantee:**
   - Quotes generated via the pricing step remain valid for **15 minutes** from generation (a live countdown timer is shown on the Quote step in `/portal/book`). If a quote expires, click **Get a new quote** to refresh it.
   - Once a parcel booking is confirmed, the agreed price is locked onto the parcel record. Subsequent tariff changes do not affect confirmed bookings.
5. **Cash on Delivery (COD) Policy:**
   - Maximum allowable COD collection per parcel is **LKR 100,000**.
   - Exact COD amounts must be collected prior to parcel handover; partial payments are not permitted.

---

## 4. Transit Service Level Agreements (SLAs) & Regional Directory

1. **Regional Service Windows:**
   SwiftDrop operates structured dispatch schedules across Sri Lanka's 25 administrative districts:
   - **Express Delivery (Colombo Metropolitan):** **Same-Day / 24 Hours** covering postal codes **10000–10500** (Colombo 01–15 and immediate inner suburbs). Bookings confirmed before 11:00 AM are dispatched on the afternoon run.
   - **Standard Delivery (Western & Southern Provinces):** **48 to 72 Hours** covering postal codes **11000–13500** (Gampaha, Negombo, Kalutara) and **80000–82500** (Galle, Matara, Hambantota).
   - **Outstation Delivery (Central, Northern, Eastern, Uva & Sabaragamuwa):** **3 to 5 Business Days** covering postal codes **20000–72500** (Kandy, Matale, Nuwara Eliya, Jaffna, Trincomalee, Batticaloa, Anuradhapura, Polonnaruwa, Kurunegala, Puttalam, Ratnapura, Kegalle, Badulla).
2. **Authoritative Sub-District Postal Directory:**
   - *Western & Colombo:* Colombo Central (`00100`), Gampaha (`11000`), Negombo (`11500`), Kalutara (`12000`).
   - *Central & Hills:* Kandy (`20000`), Kadugannawa (`20430`), Hunnasgiriya (`20948`), Matale (`21000`), Nuwara Eliya (`22200`).
   - *Sabaragamuwa:* Ratnapura (`70000`), Nivitigala (`70450`), Kegalle (`71000`), Mawanella (`71500`).
   - *Southern:* Galle (`80000`), Mirissa (`81740`), Matara (`81000`), Hambantota (`82000`), Walasmulla (`82450`).
   - *North Western & North Central:* Kurunegala (`60000`), Puttalam (`61300`), Anuradhapura (`50000`), Kahatagasdigiliya (`50130`), Polonnaruwa (`51000`).
   - *Northern & Eastern:* Jaffna (`40000`), Batticaloa (`30000`), Trincomalee (`31000`), Badulla (`90000`).
3. **Operating Calendar:**
   Linehaul operations and deliveries operate Monday through Saturday. Sundays, national mercantile holidays, and declared statutory holidays are excluded from transit SLA day calculations.

---

## 5. Parcel Lifecycle, Status Meanings & Cancellation Rules

1. **9 Canonical Parcel Statuses:**
   - `CREATED`: Booking confirmed, quote locked, and tracking number allocated.
   - `ASSIGNED`: Assigned for pickup/delivery run.
   - `PICKED_UP`: Parcel collected from sender or merchant pickup address.
   - `IN_TRANSIT`: Parcel moving between regional sortation hubs.
   - `OUT_FOR_DELIVERY`: Out on the final-mile delivery run to the recipient.
   - `DELIVERED`: Successfully delivered with recorded proof of delivery (photo, digital signature, or OTP).
   - `ATTEMPT_FAILED`: Delivery attempt was unsuccessful; parcel is held for reattempt or instructions.
   - `RETURNED`: Terminal return-to-sender state after attempt exhaustion or recipient refusal.
   - `CANCELLED`: Terminal cancelled state.
2. **Cancellation Policy:**
   - Cancellation is strictly permitted **only while a parcel is in `CREATED` status**; once picked up or in transit, cancellation is barred.
   - Note: There is currently no self-service Cancel button in the Customer or Merchant web portal UI; contact SwiftDrop support while the parcel is still in `CREATED` status.

---

## 6. Delivery Attempts, Failures, Proof of Delivery & Return-to-Sender (RTS)

1. **Maximum Delivery Attempts:**
   - SwiftDrop makes up to **3 consecutive physical delivery attempts** on separate business days.
2. **Standardized Failure Reason Codes:**
   - `RECIPIENT_UNAVAILABLE`: Recipient not present or phone unanswered (eligible for reattempt).
   - `CUSTOMER_REQUESTED_RESCHEDULE`: Recipient requested delivery at a later date/time (eligible for reattempt).
   - `ACCESS_RESTRICTED`: Gated premises, security refusal, or impassable road (eligible for reattempt).
   - `INVALID_ADDRESS`: Address incomplete or inaccurate (requires address verification before reattempt).
   - `REFUSED_BY_RECIPIENT`: Recipient declined the package (transitions immediately to `RETURNED`).
   - `DAMAGED_IN_TRANSIT`: Packaging or contents compromised (held at depot for inspection and claims).
   - `OTHER`: Exceptional circumstances noted on the attempt record.
3. **Hub Holding & Return-to-Sender:**
   - After a failed attempt, parcels are held at the destination hub for up to **5 business days**.
   - If the 3rd attempt fails or the recipient refuses delivery, the parcel transitions to `RETURNED`. Return freight is charged to the sender/merchant account.
   - On `ATTEMPT_FAILED` or `RETURNED` tracking pages, customers can click **Book replacement** to start a new booking on `/portal/book`.
4. **Proof of Delivery (POD) Visibility:**
   - Every `DELIVERED` parcel records either a **Photographic Proof**, **Digital Signature**, or **Recipient OTP** confirmation.
   - Authenticated Customers and Merchants can view and download the delivery proof photo or signature directly inside the **Parcel Detail** modal (`/dashboard`), **Order Detail** modal (`/portal/merchants/orders`), or **Private Tracking** page (`/portal/tracking/:trackingNumber`).

---

## 7. Tracking ID Standards, Public vs. Private Tracking & Privacy

1. **Tracking Number Format:**
   - Canonical tracking numbers follow the **18-character format** `SD-YYYYMMDD-XXXXXX` (where `XXXXXX` is 6 Crockford Base32 characters excluding `I`, `L`, `O`, `U` — e.g., `SD-20261120-JR47QE`).
2. **Public Tracking Privacy Masking (`/track` and `/track/:trackingNumber`):**
   - Anyone can track a parcel without signing in at `/track` or `/track/:trackingNumber` (aliases `/tracking` and `/tracking/:trackingNumber` redirect here).
   - Public tracking streams real-time milestone updates via SSE (with automatic 30-second polling fallback) and shows: tracking number (with copy button), status badge, 4-stage journey bar (`Booked`, `Picked up`, `Out for delivery`, `Delivered`), last updated timestamp, destination city, and sanitized milestones.
   - **Redacted from Public Tracking:** Full street addresses, recipient/sender phone numbers, postal codes, delivery fees, proof photos/signatures, and internal notes are never exposed publicly.
3. **Private Tracking (`/portal/tracking/:trackingNumber`):**
   - Signed-in Customers and Merchants see full pickup/dropoff addresses, Google Maps pin links, service level, attempt count (`attempt_count/max_attempts`), delivery fee, proof of delivery photo/signature download, **Share public link**, and **Receipt & Quotation**.
   - Opening `/portal/tracking` without a tracking number shows a quick-pick grid of your recent parcels and a **Search all** button.

---

## 8. Customer & Merchant Account Roles, Access & Privileges

| Capability / Area | Public Visitor (Signed Out) | Customer (`CUSTOMER`) | Merchant (`MERCHANT`) |
| :--- | :--- | :--- | :--- |
| **Landing & Public Tracking** | Browse `/`, search & track on `/track/:trackingNumber` | Full access | Full access |
| **Account & Auth** | Sign in (`/auth/login`), Register (`/auth/register`), Account recovery (via "Forgot?" link on `/auth/login`) | Signed in; redirected to `/dashboard` | Signed in; redirected to `/dashboard` |
| **Dashboard** | Redirects to `/auth/login` | Personal shipment overview (`/dashboard`) | Business KPIs, recent orders & profile (`/dashboard`) |
| **Single Parcel Booking** | Redirects to `/auth/login` | 4-step booking wizard (`/portal/book` / `/customer/book`) with Google Maps pin/link picker & quote lock | **Retains full access** to `/portal/book` **plus** B2B single order (`/portal/merchants/new`) |
| **Private Tracking & Receipts** | None | `/portal/tracking/:trackingNumber`, Customer Parcel Detail modal, **Official Receipt & Quotation** (HTML/Print PDF) | `/portal/tracking/:trackingNumber`, Order Detail modal, **4×6 QR Waybill Labels** |
| **Merchant Onboarding** | Redirects to `/auth/login` | Can apply or check application status on `/portal/merchants/apply` | Approved merchant profile (`GET /merchants/me`) |
| **Bulk CSV & Orders Table** | None | Blocked | Full access to `/portal/merchants/orders` & `/portal/merchants/import` (1–100 rows) |
| **API Keys, Webhooks & Docs** | None | Blocked | Full access to `/portal/merchants/api-keys`, `/portal/merchants/webhooks`, `/portal/merchants/docs` |
| **Notifications & Command Palette** | None | Live Notification Bell + `/notifications` inbox + `Ctrl+K` / `Cmd+K` parcel search | Live Notification Bell + `/notifications` inbox + `Ctrl+K` / `Cmd+K` order search |
| **AI Assistant** | Available on `/` & `/track*` (`Postal codes` quick action) | Available across all Customer pages (`My parcels` quick action; booking cards -> `/portal/book`) | Available across all Merchant pages (`My parcels` quick action; booking cards -> `/portal/merchants/orders`) |

- **Strict Account Isolation:** Customers can only view parcels belonging to their own account; Merchants can only view orders, API keys, and webhooks belonging to their own merchant tenant.

---

## 9. Public Pages, Sign-In, Registration & Account Recovery

1. **Landing Page (`/`):**
   - Top navigation provides quick links to **Track** (`/track`), **Send** (`/portal/book`), **How it works** (`#how-it-works`), **Merchants** (`#merchants`), a Light/Dark **Theme toggle**, **Sign in** (`/auth/login`) when signed out, or **Dashboard** (`/dashboard`) + **Sign out** when signed in.
   - Includes a hero tracking search bar, interactive 4-stage preview (`Booked`, `In transit`, `Out for delivery`, `Delivered`), and quick CTAs for **Check rate and book** (`/portal/book`) and **Apply as a merchant** (`/portal/merchants/apply`).
2. **Sign In (`/auth/login`):**
   - Sign in with email and your account credentials (with visibility toggle) or **Sign in with Google**.
   - If signing in with Google for the first time without a phone number on file, a quick **Progressive Onboarding** modal prompts for your mobile phone number and Terms & Privacy acceptance before entering `/dashboard`.
3. **Create a Customer Account (`/auth/register`, aliases `/register`, `/portal/register`):**
   - 3-step verified registration:
     1. **Email:** Enter your email to receive a 6-digit verification OTP.
     2. **Verify:** Enter the 6-digit code (includes **Change** email and cooldown-protected **Resend**).
     3. **Details:** Enter First name, Last name, Mobile phone (`+94`), login credentials, and accept Terms & Privacy. Signs you in automatically upon completion.
4. **Forgot / Account Recovery (via the recovery link on `/auth/login`):**
   - 2-step OTP recovery: request a 6-digit reset code by email, enter the OTP (with **Resend code** cooldown) plus your new credentials and confirmation, then return to `/auth/login`.

---

## 10. Customer Portal Guide & Navigation

1. **Customer Dashboard (`/dashboard`, aliases `/customer/dashboard`, `/portal/dashboard`):**
   - Top actions: **Book a parcel** (`/portal/book`) and **Track parcel** (`/portal/tracking`).
   - 3 clickable summary cards (**Active & recent parcels**, **Delivered**, **Needs attention**) filter the shipment list.
   - Shipment list supports live search, status filter tabs (**All**, **In progress**, **Needs attention**, **Delivered**, **Returned / Cancelled**), pagination (10 per page), and **Details** modal.
2. **Booking a Parcel (`/portal/book`, alias `/customer/book`):**
   - 4-step wizard (**Addresses -> Parcel -> Quote -> Confirm**) whose draft is preserved in browser `sessionStorage` while navigating:
     - **Step 1 — Addresses:** Enter Pickup and Dropoff contact name, phone, and address manually (`Enter address`) or via **`Search on map`** (`LocationPicker`). With **`Search on map`**, you can search places in Sri Lanka, drag/click the map pin, or **paste any Google Maps URL** (including `maps.app.goo.gl` / `goo.gl/maps` short links) and click **Resolve** to auto-fill street, city, and 5-digit postal code. Zone resolution matches your 5-digit postal code automatically (or lets you pick a zone from a dropdown if unmapped).
     - **Step 2 — Parcel:** Choose category presets (`Documents`, `Clothing`, `Other goods`), size presets (`Envelope · 0.5 kg`, `Small box · 2 kg`, `Medium box · 5 kg`), weight (`0.01–30 kg`), L/W/H (`0.01–150 cm`), description, service level (`STANDARD` / `EXPRESS`), and optional special instructions.
     - **Step 3 — Quote:** Shows the locked price in LKR and 15-minute expiration countdown.
     - **Step 4 — Confirm:** Reviews details and submits safely with an idempotency key so retries never create duplicate parcels. Displays tracking number, **Track this parcel**, and **View receipt**.
3. **Parcel Details & Official Receipt (`CustomerParcelDetailDialog` & `OfficialReceiptDialog`):**
   - Click **Details** on any parcel row on `/dashboard` to view Pickup/Dropoff cards (with **View pin** Google Maps links), dimensions, fee, assigned courier name/vehicle (and clickable `tel:` phone while the parcel is active), and Proof of Delivery download.
   - Click **Receipt & Quotation** to view the official receipt with QR code, itemized tariff breakdown, **Download receipt** (`.html`), or **Print / Save PDF**.
4. **Applying to Become a Merchant (`/portal/merchants/apply`):**
   - Customers can apply for a business merchant account by submitting `business_name`, `contact_email`, `contact_phone` (`+94`), and business address (`line1`, optional `line2`, `city`, optional 5-digit `postal_code`).
   - Once submitted, the page displays your application status (`PENDING` with a **Check status** button, `APPROVED` with **Open merchant dashboard**, or `REJECTED`/`SUSPENDED`).
   - *Note:* If your account was just approved while you were logged in as `CUSTOMER`, visiting a merchant route automatically refreshes your session or prompts you to sign in again at `/auth/login` to activate `MERCHANT` access.

---

## 11. Merchant Portal Guide, Bulk CSV Import & Waybill Labels

1. **Merchant Dashboard (`/dashboard` or `/merchant/dashboard`):**
   - Top CTAs: **Create order** (`/portal/merchants/new`) and **Upload CSV** (`/portal/merchants/import`).
   - 4 clickable KPI filter cards (**In progress**, **Delivered** with delivery rate %, **Needs attention**, **Total orders**), searchable/filterable **Recent orders** table (with **Copy link** and **Details**), and a right-hand **Business account** card showing your status, copyable `merchant_id`, and quick links to **API keys** and **Webhooks**.
2. **All Merchant Orders (`/portal/merchants/orders`):**
   - Full order table with search (`tracking_number`, `merchant_reference`, recipient name, city, status), status filter, sort (`Newest first`, `Oldest first`, `Status`, `City`), page size (`20`, `50`, `100`), and **Reset filters**.
   - **Batch Actions:** Select multiple rows via checkboxes to open the floating batch bar: **Print labels**, **Export CSV** (`swiftdrop-selected-orders.csv`), **Copy IDs**, or **Clear**.
   - **Order Detail & QR Labels:** Click **Details** for full pickup/dropoff pins, fee, and Proof of Delivery download, or click **Print QR label** (`WaybillLabelSheet`) to print 4×6 shipping labels with QR codes.
3. **Create Single Order (`/portal/merchants/new`):**
   - Includes a **Use business address** switch to auto-fill pickup details from your merchant profile, delivery address fields with zone lookup, parcel presets (`Small pouch 0.5 kg`, `Medium box 2 kg`, `Large box 5 kg`), optional `merchant_reference`, and `STANDARD`/`EXPRESS` selector. *(Note: Map pin picker is on `/portal/book`, not `/portal/merchants/new`.)*
4. **Bulk CSV Order Import (`/portal/merchants/import`):**
   - Drag-and-drop or select a `.csv` file (max **256 KB**, **1 to 100 rows**, auto-detects `,`, `;`, or tab delimiters) or click **Download sample CSV**.
   - Toggle **Use my business address for pickup** to auto-fill pickup columns from your merchant profile.
   - **24 Supported CSV Columns:**
     - *Pickup (5 required unless using business address switch):* `pickup_name`, `pickup_phone`, `pickup_address`, `pickup_city`, `pickup_zone_id`
     - *Dropoff (5 required):* `dropoff_name`, `dropoff_phone`, `dropoff_address`, `dropoff_city`, `dropoff_zone_id`
     - *Parcel (5 required):* `weight_kg`, `length_cm`, `width_cm`, `height_cm`, `description`
     - *Optional (9):* `merchant_reference`, `pickup_postal_code`, `pickup_latitude`, `pickup_longitude`, `pickup_map_link`, `dropoff_postal_code`, `dropoff_latitude`, `dropoff_longitude`, `dropoff_map_link`
   - Includes **Smart Column Mapping** (auto-matches Shopify/WooCommerce/Excel headers and saves your mapping), automatic Google Maps link resolution for `pickup_map_link`/`dropoff_map_link`, an inline **Fix row** modal for invalid rows, **Retry failed orders**, **Print labels**, **Download results CSV**, and **Download failed rows**.

---

## 12. Merchant API Keys, Webhooks & Developer Docs

1. **Merchant Onboarding & Eligibility:**
   - Only `APPROVED` merchants can issue API keys, configure webhooks, and submit B2B order manifests.
2. **API Keys (`/portal/merchants/api-keys`):**
   - **Format:** `sd_live_[0-9A-Za-z]{8}_[0-9A-Za-z]{32}`.
   - **Quota:** Maximum of **5 active API keys** per merchant account.
   - **Scopes:** `parcels:read` and `parcels:create`, with optional expiration (`No expiration`, `30 days`, `90 days`, `1 year`).
   - **One-Time Secret:** Plaintext keys are displayed **once** upon creation (you must copy and check the confirmation box before closing). You can revoke keys anytime with **Revoke**.
3. **Webhooks (`/portal/merchants/webhooks`):**
   - **Quota:** Maximum of **10 active webhook endpoints** per merchant account.
   - **Transport & Security:** Production endpoints require `https://` and block private/loopback/metadata IP ranges. Payloads are signed with HMAC-SHA256 using `whsec_*` secrets (inspect masked secret or sample payload directly in the UI).
   - **Retry Schedule:** Failed deliveries retry across 5 intervals: **`0s, 30s, 2m, 10m, 30m`**.
4. **Developer Docs (`/portal/merchants/docs`):**
   - Interactive reference with copyable cURL, Node.js, and Python examples for `POST /api/v1/merchant/orders` (requiring an `Idempotency-Key` UUID header), full 24-column CSV schema, webhook HMAC-SHA256 verification snippets, and error codes.

---

## 13. Notifications, Command Palette & AI Assistant Features

1. **Notifications (`/notifications` & Header Bell):**
   - Signed-in Customers and Merchants see a live **Notification Bell** in the top bar (capped at `99+` unread) connected via real-time SSE, plus toast alerts for new parcel events.
   - Click **View all notifications** (or go to `/notifications`) to filter **All** vs. **Unread**, click **View parcel** to jump straight to `/portal/tracking/:trackingNumber`, or click **Mark as read** / **Mark all as read**.
   - *Note:* Per-channel notification preferences (email/SMS toggles) are not configurable in the portal UI.
2. **Quick Search Command Palette (`Ctrl+K` / `Cmd+K`):**
   - Available in the top header (**Search**) for signed-in Customers and Merchants. Instantly search your parcels/orders by tracking number or jump directly to booking, CSV import, API keys, webhooks, docs, or notifications.
3. **SwiftDrop AI Assistant (`Ctrl+/`):**
   - Available via the bottom-right **Assistant** button across all Public, Customer, and Merchant pages (hidden on sign-in/registration pages).
   - Keeps a continuous in-memory conversation across page navigations, sign-up, and logins until you refresh the browser tab (or click **New conversation**).
   - Capabilities: `track_parcel` (public status), `estimate_shipping_fee` (requires weight, origin/destination, and L×W×H cm; returns a 1-click booking card), `get_my_active_parcels` (for signed-in Customers/Merchants), `lookup_postal_code`, and `explain_company_policies`.
   - Includes **Quick actions**, **Expand/Compact** view, **Stop** streaming, **Retry** on errors, and **Copy** reply.
   - Rate limits: 20 RPM for anonymous visitors, 60 RPM for Customers, and 100 RPM for Merchants.

---

## 14. Recipient Claims, Transit Damages & Dispute Resolution

1. **Dispute Filing Window:**
   - All claims regarding damaged package contents, missing items, or delivery discrepancies must be lodged within **7 calendar days** of the parcel reaching `DELIVERED` status.
2. **Mandatory Documentation Requirements:**
   - Authoritative SwiftDrop tracking number (`SD-YYYYMMDD-XXXXXX`).
   - High-resolution photographic evidence displaying the exterior shipping label, outer packaging damage, and compromised inner contents.
   - Original vendor commercial invoice or sales receipt establishing the declared retail value.
3. **Liability Limits & Transit Insurance:**
   - **Standard Uninsured Shipments:** Covered up to **LKR 5,000** or the proven item value (whichever is lower).
   - **Declared-Value Transit Insurance:** Optional transit insurance at **1.5% of declared parcel value** during booking, providing indemnification up to the full declared value upon approval.
4. **Claims Resolution Timeline:**
   - A formal determination and settlement notice is issued within **5 to 7 business days** of complete evidence submission.

---

## 15. Common Customer & Merchant Tasks ("Where Do I Find...?")

- **How do I book a parcel?** Go to `/portal/book` (or click **Book a pickup** / **Book a parcel** on `/` or `/dashboard`). Complete Addresses -> Parcel -> Quote -> Confirm.
- **How do I paste a Google Maps link for pickup/dropoff?** On `/portal/book` Step 1 (**Addresses**), click **Search on map**, paste the Google Maps link (including `maps.app.goo.gl` short links) into the link box, and click **Resolve**.
- **Where do I download or print my receipt?** Open `/dashboard` (click **Details** on a parcel) or `/portal/tracking/:trackingNumber`, then click **Receipt & Quotation** -> **Download receipt** or **Print / Save PDF**.
- **How do I see Proof of Delivery (photo/signature)?** Sign in and open **Details** on a `DELIVERED` parcel on `/dashboard`, `/portal/merchants/orders`, or `/portal/tracking/:trackingNumber`.
- **How do I apply to become a merchant?** Sign in as a Customer and visit `/portal/merchants/apply` (or click **Become a merchant** in the header).
- **How do I upload orders in bulk via CSV?** Sign in as an `APPROVED` Merchant and go to `/portal/merchants/import` (or click **Upload CSV** on `/dashboard` or `/portal/merchants/orders`).
- **How do I print QR shipping labels for orders?** On `/portal/merchants/orders`, click **Print QR label** on a single order, or check multiple orders and click **Print labels** in the batch bar.
- **Where do I create API keys or webhooks?** Sign in as an `APPROVED` Merchant and open `/portal/merchants/api-keys` or `/portal/merchants/webhooks` (or view code examples on `/portal/merchants/docs`).
- **How do I quickly search my parcels or switch pages?** Press `Ctrl+K` (or `Cmd+K` on Mac) when signed in to open the Command Palette.
- **Why can't I cancel a parcel in the portal?** Self-service cancellation is not available in the portal UI; parcels can only be cancelled while in `CREATED` status by contacting SwiftDrop support.
