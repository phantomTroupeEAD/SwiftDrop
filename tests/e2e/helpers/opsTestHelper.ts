import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { SELECTORS } from './selectors';

export const CORE_API_URL = process.env.CORE_API_URL || 'http://localhost:8080';

export interface ErrorGuard {
  assertNoUnexpectedErrors: () => void;
}

/**
 * Records uncaught page errors and unexpected HTTP 5xx responses during a test.
 * Pass `allow5xxUrls` only for steps that intentionally mock a 500 response.
 */
export function attachErrorGuard(
  page: Page,
  opts: { allow5xxUrlPatterns?: RegExp[] } = {},
): ErrorGuard {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    if (res.status() >= 500) {
      const url = res.url();
      const allowed = (opts.allow5xxUrlPatterns ?? []).some((rx) => rx.test(url));
      if (!allowed) {
        serverErrors.push(`${res.status()} ${res.request().method()} ${url}`);
      }
    }
  });

  return {
    assertNoUnexpectedErrors: () => {
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
      expect(serverErrors, `Unexpected 5xx responses: ${serverErrors.join('; ')}`).toEqual([]);
    },
  };
}

export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const res = await request.post(`${CORE_API_URL}/api/v1/auth/login`, {
    data: { email, password },
  });
  expect(res.ok(), `API login failed for ${email}: ${res.status()}`).toBeTruthy();
  const body = await res.json();
  const token = body?.data?.access_token;
  expect(token).toBeTruthy();
  return token;
}

export async function uiLogin(
  page: Page,
  email: string,
  password: string,
  urlPattern: RegExp,
): Promise<void> {
  await page.goto('/auth/login');
  await page.getByTestId(SELECTORS.AUTH.INPUT_EMAIL).fill(email);
  await page.getByTestId(SELECTORS.AUTH.INPUT_PASSWORD).fill(password);
  await page.getByTestId(SELECTORS.AUTH.BTN_LOGIN).click();
  await page.waitForURL(urlPattern, { timeout: 15000 });
}

export async function createTestUser(
  request: APIRequestContext,
  adminToken: string,
  opts: {
    email: string;
    password: string;
    displayName: string;
    role: 'CUSTOMER' | 'DISPATCHER' | 'ADMIN';
    phone?: string;
  },
): Promise<{ id: string; email: string; displayName: string }> {
  const res = await request.post(`${CORE_API_URL}/api/v1/admin/users`, {
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    data: {
      email: opts.email,
      password: opts.password,
      display_name: opts.displayName,
      phone: opts.phone ?? '+94771234500',
      role: opts.role,
    },
  });
  expect(res.status(), `Create user failed for ${opts.email}: ${res.status()}`).toBe(201);
  const body = await res.json();
  return {
    id: body.data.id,
    email: body.data.email,
    displayName: body.data.display_name,
  };
}

export async function bookTestParcel(
  request: APIRequestContext,
  customerToken: string,
  tag: string,
): Promise<{ id: string; trackingNumber: string }> {
  const quoteRes = await request.post(`${CORE_API_URL}/api/v1/pricing/quotes`, {
    headers: {
      Authorization: `Bearer ${customerToken}`,
      'Content-Type': 'application/json',
    },
    data: {
      origin_zone_id: 'ZONE_COLOMBO_01',
      destination_zone_id: 'ZONE_COLOMBO_01',
      actual_weight_kg: 2.2,
      dimensions: { length_cm: 22, width_cm: 16, height_cm: 12 },
      service_level: 'STANDARD',
    },
  });
  expect(quoteRes.status(), `Quote creation failed for ${tag}`).toBe(201);
  const quoteBody = await quoteRes.json();
  const quoteId = quoteBody.data.quote_id;

  const bookRes = await request.post(`${CORE_API_URL}/api/v1/parcels`, {
    headers: {
      Authorization: `Bearer ${customerToken}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    data: {
      quote_id: quoteId,
      recipient_name: `Recipient ${tag}`,
      recipient_phone: '+94719876543',
      weight_kg: 2.2,
      dimensions: { length_cm: 22, width_cm: 16, height_cm: 12 },
      pickup: {
        contact_name: `Sender ${tag}`,
        contact_phone: '+94771234567',
        address_line1: '45 Galle Road',
        city: 'Colombo',
        postal_code: '00100',
        zone_id: 'ZONE_COLOMBO_01',
      },
      dropoff: {
        contact_name: `Recipient ${tag}`,
        contact_phone: '+94719876543',
        address_line1: '18 Duplication Road',
        city: 'Colombo',
        postal_code: '00400',
        zone_id: 'ZONE_COLOMBO_01',
      },
      item_description: `E2E Test Package ${tag}`,
      special_instructions: `Handle carefully (${tag})`,
    },
  });
  expect(bookRes.status(), `Parcel booking failed for ${tag}`).toBe(201);
  const bookBody = await bookRes.json();
  return {
    id: bookBody.data.id,
    trackingNumber: bookBody.data.tracking_number,
  };
}

export async function onboardTestCourier(
  request: APIRequestContext,
  staffToken: string,
  opts: {
    email: string;
    password: string;
    name: string;
    phone?: string;
    vehicleType?: 'MOTORCYCLE' | 'VAN' | 'TRUCK';
    zoneId?: string;
  },
): Promise<{ userId: string; employeeCode: string }> {
  const res = await request.post(`${CORE_API_URL}/api/v1/dispatch/couriers/onboard`, {
    headers: {
      Authorization: `Bearer ${staffToken}`,
      'Content-Type': 'application/json',
    },
    data: {
      email: opts.email,
      password: opts.password,
      display_name: opts.name,
      phone: opts.phone ?? '+94771234599',
      vehicle_type: opts.vehicleType ?? 'MOTORCYCLE',
      current_zone_id: opts.zoneId ?? 'ZONE_COLOMBO_01',
      max_capacity: 25,
    },
  });
  expect(res.status(), `Onboard courier failed for ${opts.email}`).toBe(201);
  const body = await res.json();
  return {
    userId: body.data.user_id,
    employeeCode: body.data.employee_code,
  };
}

export async function setCourierShift(
  request: APIRequestContext,
  courierToken: string,
  status: 'ON_SHIFT' | 'OFF_SHIFT',
): Promise<void> {
  const res = await request.post(`${CORE_API_URL}/api/v1/courier/shift`, {
    headers: {
      Authorization: `Bearer ${courierToken}`,
      'Content-Type': 'application/json',
    },
    data: { target_status: status },
  });
  expect(res.ok(), `Shift toggle failed: ${res.status()}`).toBeTruthy();
}

export async function assignParcelApi(
  request: APIRequestContext,
  staffToken: string,
  parcelId: string,
  courierId: string,
  notes = 'E2E setup assignment',
): Promise<void> {
  const res = await request.post(`${CORE_API_URL}/api/v1/dispatch/assignments`, {
    headers: {
      Authorization: `Bearer ${staffToken}`,
      'Content-Type': 'application/json',
    },
    data: {
      parcel_id: parcelId,
      courier_id: courierId,
      notes,
    },
  });
  expect(res.status(), `Assign parcel failed: ${res.status()}`).toBe(201);
}

export async function startRunApi(
  request: APIRequestContext,
  courierToken: string,
  parcelId: string,
): Promise<void> {
  const res = await request.post(`${CORE_API_URL}/api/v1/courier/parcels/${parcelId}/start-run`, {
    headers: {
      Authorization: `Bearer ${courierToken}`,
      'Content-Type': 'application/json',
    },
  });
  expect(res.ok(), `Start run failed: ${res.status()}`).toBeTruthy();
}
