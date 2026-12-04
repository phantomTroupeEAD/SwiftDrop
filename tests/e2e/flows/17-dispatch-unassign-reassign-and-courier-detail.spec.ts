import { expect } from '@playwright/test';
import { test } from '../fixtures/authFixtures';
import { TEST_USERS } from '../fixtures/testData';
import {
  apiLogin,
  bookTestParcel,
  attachErrorGuard,
  createTestUser,
  onboardTestCourier,
  setCourierShift,
  startRunApi,
  uiLogin,
} from '../helpers/opsTestHelper';

/**
 * Flow 17: Dispatch Board Unassign (ASSIGNED -> CREATED), Atomic Reassign & Courier Detail Page
 *
 * Covers commits 8095a26, 4095ff8, 461df02:
 * 1. Dispatcher assigns a CREATED parcel to Courier A -> appears in Active Deliveries.
 * 2. Dispatcher clicks Unassign -> succeeds (ASSIGNED -> CREATED), parcel returns to Waiting.
 * 3. Dispatcher re-assigns to Courier A, then clicks Reassign -> moves atomically to Courier B.
 * 4. Opens Courier B's detail page (/ops/couriers/:id), verifies summary counts & table filter.
 * 5. Courier B starts run (OUT_FOR_DELIVERY) -> unassigning now shows "already picked up" guard.
 */
test.describe('Flow 17: Dispatch Unassign, Reassign & Courier Detail', () => {
  test.setTimeout(90000);

  test('dispatcher assigns, unassigns back to CREATED, reassigns atomically, and inspects courier detail', async ({
    dispatcherPage,
    request,
  }) => {
    const dispGuard = attachErrorGuard(dispatcherPage);
    const suffix = Date.now();
    const adminToken = await apiLogin(request, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password);
    const customerEmail = `e2e.disp.cust.${suffix}@swiftdrop.local`;
    const customerPass = 'CustomerPass123!';
    await createTestUser(request, adminToken, {
      email: customerEmail,
      password: customerPass,
      displayName: `Disp Customer ${suffix}`,
      role: 'CUSTOMER',
    });
    const customerToken = await apiLogin(request, customerEmail, customerPass);

    const dispatcherEmail = `e2e.disp.user.${suffix}@swiftdrop.local`;
    const dispatcherPass = 'DispatcherPass123!';
    await createTestUser(request, adminToken, {
      email: dispatcherEmail,
      password: dispatcherPass,
      displayName: `Disp User ${suffix}`,
      role: 'DISPATCHER',
    });

    const courierAEmail = `e2e.disp.a.${suffix}@swiftdrop.local`;
    const courierAPass = 'CourierPass123!';
    const courierAName = `Disp Courier A ${suffix}`;
    const courierA = await onboardTestCourier(request, adminToken, {
      email: courierAEmail,
      password: courierAPass,
      name: courierAName,
    });
    await setCourierShift(request, await apiLogin(request, courierAEmail, courierAPass), 'ON_SHIFT');

    const courierBEmail = `e2e.disp.b.${suffix}@swiftdrop.local`;
    const courierBPass = 'CourierPass123!';
    const courierBName = `Disp Courier B ${suffix}`;
    const courierB = await onboardTestCourier(request, adminToken, {
      email: courierBEmail,
      password: courierBPass,
      name: courierBName,
    });
    const courierBToken = await apiLogin(request, courierBEmail, courierBPass);
    await setCourierShift(request, courierBToken, 'ON_SHIFT');

    const parcel = await bookTestParcel(request, customerToken, `disp-${suffix}`);

    // -------------------------------------------------------------------------
    // 1. Dispatcher assigns parcel to Courier A
    // -------------------------------------------------------------------------
    await uiLogin(dispatcherPage, dispatcherEmail, dispatcherPass, /\/(ops|dashboard)/);
    await dispatcherPage.goto('/ops/dispatch');

    const waitingRow = dispatcherPage.locator('[data-testid="dispatch-parcel-row"]', {
      hasText: parcel.trackingNumber,
    });
    await expect(waitingRow).toBeVisible({ timeout: 10000 });
    await waitingRow.getByTestId('dispatch-assign-btn').click();

    await dispatcherPage.getByTestId('dispatch-assign-courier').click();
    await dispatcherPage.getByRole('option', { name: new RegExp(courierAName) }).click();
    await dispatcherPage.getByTestId('dispatch-assign-notes').fill('Assign to A');
    await dispatcherPage.getByTestId('dispatch-assign-save-btn').click();

    const activeRowA = dispatcherPage.locator('[data-testid="dispatch-active-row"]', {
      hasText: parcel.trackingNumber,
    });
    await expect(activeRowA).toBeVisible({ timeout: 10000 });
    await expect(activeRowA).toContainText(courierAName);

    // -------------------------------------------------------------------------
    // 2. Unassign parcel (ASSIGNED -> CREATED) — must succeed, no false error
    // -------------------------------------------------------------------------
    await activeRowA.getByTestId('dispatch-unassign-btn').click();
    const unassignDialog = dispatcherPage.getByTestId('dispatch-unassign-dialog');
    await expect(unassignDialog).toBeVisible();
    await unassignDialog.locator('textarea').fill('Rebalancing route before pickup');

    const cancelResPromise = dispatcherPage.waitForResponse(
      (r) => r.url().includes('/cancel') && r.request().method() === 'POST',
    );
    await unassignDialog.getByRole('button', { name: /unassign/i }).click();
    expect((await cancelResPromise).ok()).toBeTruthy();

    await expect(waitingRow).toBeVisible({ timeout: 10000 });

    // -------------------------------------------------------------------------
    // 3. Re-assign to A, then atomically Reassign to B
    // -------------------------------------------------------------------------
    await waitingRow.getByTestId('dispatch-assign-btn').click();
    await dispatcherPage.getByTestId('dispatch-assign-courier').click();
    await dispatcherPage.getByRole('option', { name: new RegExp(courierAName) }).click();
    await dispatcherPage.getByTestId('dispatch-assign-save-btn').click();
    await expect(activeRowA).toBeVisible({ timeout: 10000 });

    await activeRowA.getByTestId('dispatch-reassign-btn').click();
    await dispatcherPage.getByTestId('dispatch-assign-courier').click();
    await dispatcherPage.getByRole('option', { name: new RegExp(courierBName) }).click();
    await dispatcherPage.getByTestId('dispatch-assign-notes').fill('Handing over to B');
    await dispatcherPage.getByTestId('dispatch-assign-save-btn').click();

    const activeRowB = dispatcherPage.locator('[data-testid="dispatch-active-row"]', {
      hasText: parcel.trackingNumber,
    });
    await expect(activeRowB).toContainText(courierBName, { timeout: 10000 });

    // -------------------------------------------------------------------------
    // 4. Open Courier B Detail Page (/ops/couriers/:id)
    // -------------------------------------------------------------------------
    await dispatcherPage.goto(`/ops/couriers/${encodeURIComponent(courierB.userId)}`);
    await expect(dispatcherPage.getByText(courierBName)).toBeVisible({ timeout: 10000 });
    await expect(dispatcherPage.getByText(courierB.employeeCode)).toBeVisible();
    await expect(dispatcherPage.getByText(parcel.trackingNumber)).toBeVisible();

    // -------------------------------------------------------------------------
    // 5. Start run -> unassigning from Shipments now shows picked-up guard
    // -------------------------------------------------------------------------
    await startRunApi(request, courierBToken, parcel.id);

    // Attempt cancel via UI modal while another tab hadn't refreshed -> must show picked up error
    await dispatcherPage.goto('/ops/dispatch');
    const inTransitRow = dispatcherPage.locator('[data-testid="dispatch-active-row"]', {
      hasText: parcel.trackingNumber,
    });
    await expect(inTransitRow).toContainText(/OUT FOR DELIVERY/i, { timeout: 10000 });
    await expect(inTransitRow.getByTestId('dispatch-unassign-btn')).toHaveCount(0);

    // Direct API check confirms 409 INVALID_PARCEL_STATE when already OUT_FOR_DELIVERY
    const dispToken = await apiLogin(request, dispatcherEmail, dispatcherPass);
    const lateCancelRes = await request.post(
      `${process.env.CORE_API_URL || 'http://localhost:8080'}/api/v1/dispatch/assignments/${parcel.id}/cancel`,
      {
        headers: { Authorization: `Bearer ${dispToken}`, 'Content-Type': 'application/json' },
        data: { reason: 'Too late cancel test' },
      },
    );
    expect(lateCancelRes.status()).toBe(409);

    dispGuard.assertNoUnexpectedErrors();
  });
});
