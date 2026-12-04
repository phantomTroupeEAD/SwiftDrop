import { expect } from '@playwright/test';
import { test } from '../fixtures/authFixtures';
import { TEST_USERS } from '../fixtures/testData';
import {
  apiLogin,
  assignParcelApi,
  attachErrorGuard,
  bookTestParcel,
  createTestUser,
  onboardTestCourier,
  setCourierShift,
  uiLogin,
} from '../helpers/opsTestHelper';

/**
 * Flow 18: Shipment Journey Dialog & Parcel Tracking Audit Log
 *
 * Covers commits 46c95d2, 9409bf6, 461df02:
 * 1. Dispatcher opens /ops/shipments and clicks View Journey on an ASSIGNED parcel:
 *    - Dialog renders without horizontal clipping (scrollWidth <= clientWidth).
 *    - Shows Assigned Courier (name + employee_code) and Assigned by Dispatcher (name/email).
 *    - Profile link points to /ops/couriers/:id; Open in Lookup points to /ops/tracking?tracking=...
 * 2. Simulating a 500 on /participants renders a non-blocking warning banner in the dialog.
 * 3. Following Open in Lookup to /ops/tracking?tracking=... auto-runs lookup and displays
 *    Dispatch & Delivery Team, Sender & Recipient, Route/Specs/Fee, and the Operational Audit Log table.
 */
test.describe('Flow 18: Shipment Journey & Tracking Audit Log', () => {
  test.setTimeout(90000);

  test('journey popup shows courier & dispatcher without clipping, surfaces participant errors, and links to full tracking audit log', async ({
    dispatcherPage,
    request,
  }) => {
    const dispGuard = attachErrorGuard(dispatcherPage);
    const suffix = Date.now();
    const adminToken = await apiLogin(request, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password);

    const dispatcherEmail = `e2e.journey.disp.${suffix}@swiftdrop.local`;
    const dispatcherPass = 'DispatcherPass123!';
    const dispatcherName = `Journey Dispatcher ${suffix}`;
    await createTestUser(request, adminToken, {
      email: dispatcherEmail,
      password: dispatcherPass,
      displayName: dispatcherName,
      role: 'DISPATCHER',
    });
    const dispToken = await apiLogin(request, dispatcherEmail, dispatcherPass);

    const customerEmail = `e2e.journey.cust.${suffix}@swiftdrop.local`;
    const customerPass = 'CustomerPass123!';
    await createTestUser(request, adminToken, {
      email: customerEmail,
      password: customerPass,
      displayName: `Journey Customer ${suffix}`,
      role: 'CUSTOMER',
    });
    const customerToken = await apiLogin(request, customerEmail, customerPass);

    const courierEmail = `e2e.journey.${suffix}@swiftdrop.local`;
    const courierPass = 'CourierPass123!';
    const courierName = `Journey Courier ${suffix}`;
    const courier = await onboardTestCourier(request, adminToken, {
      email: courierEmail,
      password: courierPass,
      name: courierName,
    });
    await setCourierShift(request, await apiLogin(request, courierEmail, courierPass), 'ON_SHIFT');

    const parcel = await bookTestParcel(request, customerToken, `journey-${suffix}`);
    await assignParcelApi(request, dispToken, parcel.id, courier.userId, 'Journey E2E assignment');

    // -------------------------------------------------------------------------
    // 1. Open /ops/shipments and inspect View Journey popup
    // -------------------------------------------------------------------------
    await uiLogin(dispatcherPage, dispatcherEmail, dispatcherPass, /\/(ops|dashboard)/);
    await dispatcherPage.goto('/ops/shipments');

    const shipmentRow = dispatcherPage.locator('tr', { hasText: parcel.trackingNumber });
    await expect(shipmentRow).toBeVisible({ timeout: 10000 });
    await shipmentRow.getByRole('button', { name: /View Journey/i }).click();

    const dialog = dispatcherPage.getByTestId('shipment-journey-dialog');
    await expect(dialog).toBeVisible({ timeout: 10000 });
    await expect(dialog).toContainText(parcel.trackingNumber);
    await expect(dialog).toContainText(courierName);
    await expect(dialog).toContainText(courier.employeeCode);
    await expect(dialog).toContainText(dispatcherEmail);

    // Verify no horizontal overflow / edge clipping
    const clipped = await dialog.evaluate((el) => el.scrollWidth > el.clientWidth + 2);
    expect(clipped).toBe(false);

    // Verify Profile and Open in Lookup links
    const profileLink = dialog.getByRole('link', { name: /Profile/i });
    await expect(profileLink).toHaveAttribute('href', `/ops/couriers/${courier.userId}`);

    const lookupLink = dialog.getByRole('link', { name: /Open in Lookup/i });
    await expect(lookupLink).toHaveAttribute(
      'href',
      `/ops/tracking?tracking=${encodeURIComponent(parcel.trackingNumber)}`,
    );

    // -------------------------------------------------------------------------
    // 2. Navigate via Open in Lookup -> /ops/tracking?tracking=... auto-loads
    // -------------------------------------------------------------------------
    await lookupLink.click();
    await expect(dispatcherPage).toHaveURL(
      new RegExp(`/ops/tracking\\?tracking=${parcel.trackingNumber}`),
      { timeout: 10000 },
    );

    const lookupRoot = dispatcherPage.getByTestId('parcel-tracking-lookup');
    await expect(lookupRoot).toContainText(parcel.trackingNumber, { timeout: 10000 });
    await expect(lookupRoot).toContainText(courierName);
    await expect(lookupRoot).toContainText(dispatcherEmail);
    await expect(lookupRoot).toContainText('Route, Specifications & Fee');
    await expect(lookupRoot).toContainText('Operational audit log');
    await expect(lookupRoot.locator('table')).toContainText('ASSIGNED');

    // Assert zero 5xx errors occurred during normal Journey + Tracking Audit Log inspection
    dispGuard.assertNoUnexpectedErrors();

    // -------------------------------------------------------------------------
    // 3. Verify non-blocking warning banner when /participants fails (500)
    // -------------------------------------------------------------------------
    await dispatcherPage.goto('/ops/shipments');
    await dispatcherPage.route('**/api/v1/dispatch/parcels/*/participants', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Simulated participants failure' } }),
      });
    });

    const rowAgain = dispatcherPage.locator('tr', { hasText: parcel.trackingNumber });
    await expect(rowAgain).toBeVisible({ timeout: 10000 });
    await rowAgain.getByRole('button', { name: /View Journey/i }).click();

    await expect(dialog).toContainText(/Participant details unavailable/i, { timeout: 10000 });
  });
});
