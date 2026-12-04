# Dispatch & Couriers Module API Specifications (`/api/v1/dispatch`, `/api/v1/courier/shift`)

> **Module:** `internal/dispatch` | **Owner:** Member 3 — Dispatch, Couriers & Proof of Delivery | **Status:** Active (Phase 5)

---

## 1. Register Courier Profile

Onboards an existing authenticated user into the operational courier delivery fleet. The target user account must exist in the identity store and possess the `COURIER` role.

- **Method / Path:** `POST /api/v1/dispatch/couriers`
- **Auth Required:** Bearer JWT (`ADMIN`, `DISPATCHER`)
- **Headers:** 
  - `Authorization: Bearer <token>`
  - `Content-Type: application/json`

### Request Body
```json
{
  "user_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "employee_code": "CR-7001",
  "vehicle_type": "MOTORCYCLE",
  "max_capacity": 25,
  "current_zone_id": "ZONE_COLOMBO_01"
}
```

### Success Response (`201 Created`)
```json
{
  "data": {
    "user_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "employee_code": "CR-7001",
    "vehicle_type": "MOTORCYCLE",
    "max_capacity": 25,
    "status": "OFF_SHIFT",
    "current_zone_id": "ZONE_COLOMBO_01",
    "is_active": true,
    "created_at": "2026-11-02T10:00:00Z"
  }
}
```

### Error Responses
- `400 Bad Request`: `INVALID_REQUEST_BODY` — Malformed JSON or unreadable payload.
- `401 Unauthorized`: `AUTH_UNAUTHORIZED` — Missing or expired bearer token.
- `403 Forbidden`: `AUTH_FORBIDDEN` — Insufficient role permissions.
- `404 Not Found`: `USER_NOT_FOUND` — User account with specified `user_id` does not exist in identity store.
- `409 Conflict`: `COURIER_PROFILE_EXISTS` — Operational fleet profile already exists for this `user_id` (BR-FLT-001).
- `422 Unprocessable Entity`: `USER_NOT_A_COURIER` — Target user exists but does not possess the `COURIER` role (e.g. `ADMIN`, `DISPATCHER`, `MERCHANT`, `CUSTOMER`).
- `422 Unprocessable Entity`: `VALIDATION_FAILED` — Invalid UUID format, unknown vehicle type, or out-of-range capacity.
- `503 Service Unavailable`: `DATABASE_UNAVAILABLE` — Database connection is not available; query rejected per ACID durability rules.

---

## 1.0.1 Onboard New Courier (One-Step Account + Fleet Profile)

Creates a new `COURIER`-role user account and registers their operational fleet profile in one workflow. Allowed for both `DISPATCHER` and `ADMIN` roles (`COURIER` role is hardcoded server-side). `employee_code` is optional on both `POST /api/v1/dispatch/couriers` and `POST /api/v1/dispatch/couriers/onboard`—when omitted or blank, the server auto-generates `CR-1001`, `CR-1002`, etc. via `courier_employee_code_seq`.

- **Method / Path:** `POST /api/v1/dispatch/couriers/onboard`
- **Auth Required:** Bearer JWT (`ADMIN`, `DISPATCHER`)
- **Headers:**
  - `Authorization: Bearer <token>`
  - `Content-Type: application/json`

### Request Body
```json
{
  "email": "kasun@swiftdrop.local",
  "password": "SecurePassword123",
  "display_name": "Kasun Perera",
  "phone": "+94771234567",
  "employee_code": "CR-7001",
  "vehicle_type": "MOTORCYCLE",
  "max_capacity": 25,
  "current_zone_id": "ZONE_COLOMBO_01"
}
```

### Success Response (`201 Created`)
Returns the created `CourierProfileResponse` (`{ "data": { user_id, employee_code, vehicle_type, max_capacity, status: "OFF_SHIFT", current_zone_id, is_active: true, created_at } }`).

### Error Responses
- `400 Bad Request`: `INVALID_EMAIL`, `WEAK_PASSWORD`, `INVALID_PHONE`, `INVALID_VEHICLE_TYPE`, `INVALID_ZONE_ID`
- `403 Forbidden`: `AUTH_FORBIDDEN`
- `409 Conflict`: `EMAIL_ALREADY_EXISTS`, `COURIER_PROFILE_EXISTS`
- `422 Unprocessable Entity`: `VALIDATION_FAILED`

---

## 1.1 List Eligible Courier Candidates

Retrieves active identity users holding the `COURIER` role who do not yet have an active operational profile in the delivery fleet. Used by the Dispatcher frontend to populate onboarding dropdown selections without requiring manual UUID entry.

- **Method / Path:** `GET /api/v1/dispatch/couriers/candidates`
- **Auth Required:** Bearer JWT (`ADMIN`, `DISPATCHER`)
- **Headers:** 
  - `Authorization: Bearer <token>`

### Success Response (`200 OK`)
```json
{
  "data": [
    {
      "user_id": "018f4a7c-1003-7000-8000-000000000003",
      "display_name": "Kamal Perera",
      "email": "courier@swiftdrop.local",
      "phone": "+94770000003"
    }
  ]
}
```

### Error Responses
- `401 Unauthorized`: `AUTH_UNAUTHORIZED` — Missing or expired bearer token.
- `403 Forbidden`: `AUTH_FORBIDDEN` — Caller lacks `DISPATCHER` or `ADMIN` role.
- `503 Service Unavailable`: `DATABASE_UNAVAILABLE` — Database connection is offline.

---

## 2. List Couriers by Zone

Retrieves active couriers and their concurrent parcel workload counts, optionally filtered by delivery zone.

- **Method / Path:** `GET /api/v1/dispatch/couriers`
- **Auth Required:** Bearer JWT (`DISPATCHER`, `ADMIN`)
- **Query Parameters:**
  - `zone_id` (string, optional): Target delivery zone code (e.g. `ZONE_COLOMBO_01`).

### Success Response (`200 OK`)
```json
{
  "data": [
    {
      "user_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "courier_name": "Kasun Perera",
      "employee_code": "CR-7001",
      "current_zone_id": "ZONE_COLOMBO_01",
      "active_count": 5,
      "max_capacity": 25,
      "status": "ON_SHIFT",
      "vehicle_type": "MOTORCYCLE"
    }
  ]
}
```

---

## 3. Get Live Dispatch Board

Retrieves an operational snapshot of pending unassigned parcels and current courier loads for a delivery zone.

- **Method / Path:** `GET /api/v1/dispatch/board`
- **Auth Required:** Bearer JWT (`DISPATCHER`, `ADMIN`)
- **Query Parameters:**
  - `zone_id` (string, optional): Target delivery zone code.

### Success Response (`200 OK`)
```json
{
  "data": {
    "zone_id": "ZONE_COLOMBO_01",
    "unassigned_parcels": [
      {
        "id": "7fa85f64-5717-4562-b3fc-2c963f66afa7",
        "tracking_number": "SD-20261102-1001",
        "weight_kg": 2.5,
        "recipient_city": "Colombo",
        "status": "CREATED",
        "created_at": "2026-11-02T09:15:00Z"
      }
    ],
    "assigned_parcels": [
      {
        "id": "7fa85f64-5717-4562-b3fc-2c963f66afa8",
        "tracking_number": "SD-20261102-1002",
        "weight_kg": 4.0,
        "recipient_city": "Colombo",
        "status": "ASSIGNED",
        "courier_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
      }
    ],
    "courier_loads": [
      {
        "user_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        "courier_name": "Kasun Perera",
        "employee_code": "CR-7001",
        "current_zone_id": "ZONE_COLOMBO_01",
        "active_count": 5,
        "max_capacity": 25,
        "status": "ON_SHIFT",
        "vehicle_type": "MOTORCYCLE"
      }
    ]
  }
}
```

---

## 4. Assign Parcel to Courier

Assigns an eligible parcel (`CREATED` or `ATTEMPT_FAILED`) to an on-shift courier with sufficient remaining capacity. Serialized via pessimistic row locking (AT-013).

- **Method / Path:** `POST /api/v1/dispatch/assignments`
- **Auth Required:** Bearer JWT (`DISPATCHER`, `ADMIN`)
- **Headers:**
  - `Authorization: Bearer <token>`
  - `Content-Type: application/json`
  - `Idempotency-Key: <uuid>` (optional)

### Request Body
```json
{
  "parcel_id": "7fa85f64-5717-4562-b3fc-2c963f66afa7",
  "courier_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "notes": "Fragile glassware, handle with extra care"
}
```

### Success Response (`201 Created`)
```json
{
  "data": {
    "assignment_id": "1fa85f64-5717-4562-b3fc-2c963f66afa1",
    "parcel_id": "7fa85f64-5717-4562-b3fc-2c963f66afa7",
    "courier_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "assigned_by": "0fa85f64-5717-4562-b3fc-2c963f66afa0",
    "status": "ACTIVE",
    "assigned_at": "2026-11-02T10:15:00Z"
  }
}
```

### Error Responses
- `400 Bad Request`: `INVALID_COMMAND` — Invalid UUID formatting.
- `404 Not Found`: `COURIER_NOT_FOUND` — Courier profile does not exist.
- `409 Conflict`: `COURIER_CAPACITY_EXCEEDED` — Courier active workload $\ge$ max capacity.
- `409 Conflict`: `COURIER_NOT_ON_SHIFT` — Courier is not currently in `ON_SHIFT` state.
- `409 Conflict`: `PARCEL_ALREADY_ASSIGNED` — Parcel currently has another active assignment (**AT-013**).
- `409 Conflict`: `INVALID_PARCEL_STATE` — Parcel is not in `CREATED` or `ATTEMPT_FAILED`.

---

## 5. Cancel Courier Assignment

Cancels an active assignment, freeing up driver capacity and reverting the parcel status to `CREATED`.

- **Method / Path:** `POST /api/v1/dispatch/assignments/{id}/cancel`
- **Auth Required:** Bearer JWT (`DISPATCHER`, `ADMIN`)
- **Headers:**
  - `Authorization: Bearer <token>`
  - `Content-Type: application/json`

> **Note on `{id}` parameter:** The URL path parameter `{id}` accepts the target parcel UUID. Active assignment resolution fetches and locks the active assignment record for the specified parcel atomically.

### Request Body
```json
{
  "reason": "Courier vehicle mechanical breakdown on route"
}
```
*(Accepts either `"reason"` or `"cancellation_reason"` for maximum client backward-compatibility).*

### Success Response (`200 OK`)
```json
{
  "data": {
    "assignment_id": "1fa85f64-5717-4562-b3fc-2c963f66afa1",
    "parcel_id": "7fa85f64-5717-4562-b3fc-2c963f66afa7",
    "status": "CANCELLED",
    "ended_at": "2026-11-02T10:45:00Z",
    "reason": "Courier vehicle mechanical breakdown on route"
  }
}
```

### Error Responses
- `404 Not Found`: `ASSIGNMENT_NOT_FOUND` — Assignment ID does not exist.
- `409 Conflict`: `ASSIGNMENT_ALREADY_CLOSED` — Assignment was previously completed or cancelled.

---

## 6. Reschedule Failed Parcel

Dispatcher approves and authorizes a new delivery reattempt for a parcel previously marked `ATTEMPT_FAILED`.

- **Method / Path:** `POST /api/v1/dispatch/parcels/{id}/reschedule`
- **Auth Required:** Bearer JWT (`DISPATCHER`, `ADMIN`)

### Request Body
```json
{
  "courier_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "notes": "Customer confirmed availability for reattempt between 2-4 PM"
}
```

### Success Response (`200 OK`)
```json
{
  "data": {
    "assignment_id": "2fa85f64-5717-4562-b3fc-2c963f66afa2",
    "parcel_id": "7fa85f64-5717-4562-b3fc-2c963f66afa7",
    "courier_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "assigned_by": "0fa85f64-5717-4562-b3fc-2c963f66afa0",
    "status": "ACTIVE",
    "assigned_at": "2026-11-02T11:00:00Z"
  }
}
```

---

## 7. Toggle Courier Shift

Transitions a courier between operational shift states (`ON_SHIFT`, `OFF_SHIFT`, `ON_BREAK`). Supports self-service toggling by couriers as well as administrative override by dispatchers/admins.

- **Method / Path:** `GET /api/v1/courier/shift` (reads the authenticated courier's current shift status) & `POST /api/v1/courier/shift` (transitions shift status)

---

## 7. Reassign Courier (Before Pickup)

Atomically cancels the active assignment for an `ASSIGNED` parcel and assigns it to another eligible courier in a single transaction.

- **Method / Path:** `POST /api/v1/dispatch/assignments/{id}/reassign` (`{id}` is the parcel UUID)
- **Auth Required:** Bearer JWT (`ADMIN`, `DISPATCHER`)
- **Request Body:** `{ "courier_id": "<uuid>", "reason": "Courier vehicle breakdown" }`
- **Success (`200 OK`):** Returns `{ "data": AssignmentResultDTO }`.
- **Errors:** `409 INVALID_PARCEL_STATE` (if already `PICKED_UP` or later), `409 COURIER_NOT_ON_SHIFT` / `COURIER_CAPACITY_EXCEEDED`, `403 FORBIDDEN`.

---

## 8. List Courier Packages (Assigned, Delivering, Delivered, Cancelled)

Returns courier metadata, per-category counts (`assigned`, `delivering`, `delivered`, `cancelled`, `total`), and paginated parcel history for a specific courier.

- **Method / Path:** `GET /api/v1/dispatch/couriers/{id}/parcels`
- **Auth Required:** Bearer JWT (`ADMIN`, `DISPATCHER`)
- **Query Params:** `category` (`ALL` | `ASSIGNED` | `DELIVERING` | `DELIVERED` | `CANCELLED`), `q` (tracking #, recipient, or city), `page` (default `1`), `per_page` (default `20`, max `100`).
- **Success (`200 OK`):** Returns `{ "data": { courier, summary, items, page, per_page, total_items } }`.
- **Errors:** `400 INVALID_COMMAND` (invalid UUID or category), `403 FORBIDDEN`, `404 COURIER_NOT_FOUND`.

---

## 9. Parcel Participants & Actor Resolution

Returns involved people for a parcel's journey view (`sender`, `merchant_name`, assigned `courier`, `assigned_by` dispatcher, and `actor_names` map for status history).

- **Method / Path:** `GET /api/v1/dispatch/parcels/{id}/participants`
- **Auth Required:** Bearer JWT (`ADMIN`, `DISPATCHER`)
- **Success (`200 OK`):** Returns `{ "data": { parcel_id, sender, merchant_name, courier, assigned_by, assigned_at, actor_names } }`.
- **Errors:** `400 INVALID_COMMAND`, `403 FORBIDDEN`, `404 PARCEL_NOT_FOUND`.
- **Auth Required:** Bearer JWT (`COURIER`, `DISPATCHER`, `ADMIN`)

### Request Body
#### Courier Self-Service:
```json
{
  "target_status": "ON_SHIFT"
}
```

#### Administrative Override (Dispatcher / Admin):
```json
{
  "courier_id": "018f4a7c-1003-7000-8000-000000000008",
  "target_status": "ON_BREAK"
}
```

### Success Response (`200 OK`)
```json
{
  "data": {
    "courier_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "new_status": "ON_SHIFT",
    "updated_at": "2026-11-02T08:00:00Z"
  }
}
```

### Error Responses
- `400 Bad Request`: `INVALID_SHIFT_TRANSITION` — Transition not allowed for self-service or illegal shift order.
- `403 Forbidden`: `COURIER_SUSPENDED` — Courier is administratively suspended and cannot change status.
