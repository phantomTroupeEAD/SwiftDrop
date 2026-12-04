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
  startRunApi,
  uiLogin,
} from '../helpers/opsTestHelper';

/**
 * Flow 16: Courier Shift Persistence & Soft-Delete / Deactivation Guardrails
 *
 * Covers commits 8a679b2, 6552c7e, ef1773c:
 * 1. Courier loads dashboard, sees single shift toggle button reflecting persisted status,
 *    toggles OFF_SHIFT -> ON_SHIFT, reloads, and verifies ON_SHIFT persists.
 * 2. Admin deletes/deactivates a courier who only has a pre-pickup (ASSIGNED) parcel:
 *    - Deletion succeeds, parcel automatically reverts to CREATED (Waiting queue),
 *    - Deleted courier is excluded from /ops/dispatch courier candidates.
 * 3. Admin attempts to delete/deactivate a courier who has an OUT_FOR_DELIVERY parcel:
 *    - Blocked with error banner; courier remains active.
 */
test.describe('Flow 16: Courier Shift & Deactivation Guardrails', () => {
  test.setTimeout(90000);

  test('shift toggle persists on reload; deactivation auto-unassigns pre-pickup parcels and blocks in-transit parcels', async ({
    adminPage,
    courierPage,
    dispatcherPage,
    request,
  }) => {
    const adminGuard = attachErrorGuard(adminPage);
    const courierGuard = attachErrorGuard(courierPage);
    const dispGuard = attachErrorGuard(dispatcherPage);
    const suffix = Date.now();
    const adminToken = await apiLogin(request, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password);
    const customerEmail = `e2e.guard.cust.${suffix}@swiftdrop.local`;
    const customerPass = 'CustomerPass123!';
    await createTestUser(request, adminToken, {
      email: customerEmail,
      password: customerPass,
      displayName: `Guard Customer ${suffix}`,
      role: 'CUSTOMER',
    });
    const customerToken = await apiLogin(request, customerEmail, customerPass);

    const dispatcherEmail = `e2e.guard.disp.${suffix}@swiftdrop.local`;
    const dispatcherPass = 'DispatcherPass123!';
    await createTestUser(request, adminToken, {
      email: dispatcherEmail,
      password: dispatcherPass,
      displayName: `Guard Dispatcher ${suffix}`,
      role: 'DISPATCHER',
    });

    const courierAEmail = `e2e.guard.a.${suffix}@swiftdrop.local`;
    const courierAPass = 'CourierPass123!';
    const courierAName = `Guard Courier A ${suffix}`;
    const courierA = await onboardTestCourier(request, adminToken, {
      email: courierAEmail,
      password: courierAPass,
      name: courierAName,
    });

    const courierBEmail = `e2e.guard.b.${suffix}@swiftdrop.local`;
    const courierBPass = 'CourierPass123!';
    const courierBName = `Guard Courier B ${suffix}`;
    const courierB = await onboardTestCourier(request, adminToken, {
      email: courierBEmail,
      password: courierBPass,
      name: courierBName,
    });

    // -------------------------------------------------------------------------
    // 1. Courier A logs in, verifies single shift toggle button & persistence
    // -------------------------------------------------------------------------
    await uiLogin(courierPage, courierAEmail, courierAPass, /\/(courier|dashboard)/);

    const startShiftBtn = courierPage.getByRole('button', { name: 'Start shift' });
    const endShiftBtn = courierPage.getByRole('button', { name: 'End shift' });
    await expect(startShiftBtn).toBeVisible({ timeout: 10000 });
    await expect(endShiftBtn).toBeHidden();

    const shiftResPromise = courierPage.waitForResponse(
      (r) => r.url().includes('/api/v1/courier/shift') && r.request().method() === 'POST',
    );
    await startShiftBtn.click();
    expect((await shiftResPromise).ok()).toBeTruthy();

    await expect(endShiftBtn).toBeVisible({ timeout: 10000 });
    await expect(startShiftBtn).toBeHidden();

    await courierPage.reload();
    await expect(courierPage.getByRole('button', { name: 'End shift' })).toBeVisible({ timeout: 10000 });

    // Put Courier B on shift too and assign 1 parcel to each
    const courierBToken = await apiLogin(request, courierBEmail, courierBPass);
    await setCourierShift(request, courierBToken, 'ON_SHIFT');

    const parcelA = await bookTestParcel(request, customerToken, `guard-a-${suffix}`);
    const parcelB = await bookTestParcel(request, customerToken, `guard-b-${suffix}`);
    await assignParcelApi(request, adminToken, parcelA.id, courierA.userId, 'Pre-pickup test');
    await assignParcelApi(request, adminToken, parcelB.id, courierB.userId, 'In-transit test');

    // Courier B starts delivery run -> parcelB is now OUT_FOR_DELIVERY
    await startRunApi(request, courierBToken, parcelB.id);

    // -------------------------------------------------------------------------
    // 2. Admin deletes Courier A (only ASSIGNED parcel) -> succeeds & unassigns
    // -------------------------------------------------------------------------
    await uiLogin(adminPage, TEST_USERS.ADMIN.email, TEST_USERS.ADMIN.password, /\/(ops|admin|dashboard)/);
    await adminPage.goto('/ops/users');
    await expect(adminPage.getByTestId('admin-users-table')).toBeVisible();

    await adminPage.getByTestId('admin-users-search').fill(courierAEmail);
    const rowA = adminPage.locator('tr', { hasText: courierAEmail });
    await expect(rowA).toBeVisible({ timeout: 10000 });
    await rowA.getByTestId('admin-user-delete-btn').click();

    await adminPage.getByTestId('admin-user-delete-confirm-btn').click();
    await expect(adminPage.getByText(/deleted|removed|deactivated/i)).toBeVisible({ timeout: 10000 });

    // Verify on Dispatcher board: parcelA is back in Waiting (CREATED) and Courier A is hidden
    await uiLogin(dispatcherPage, dispatcherEmail, dispatcherPass, /\/(ops|dashboard)/);
    await dispatcherPage.goto('/ops/dispatch');
    await expect(dispatcherPage.getByTestId('dispatch-parcels-table')).toBeVisible({ timeout: 10000 });
    await expect(
      dispatcherPage.getByTestId('dispatch-parcels-table').getByText(parcelA.trackingNumber),
    ).toBeVisible({ timeout: 10000 });
    await expect(
      dispatcherPage.getByTestId('dispatch-couriers').getByText(courierAName),
    ).toHaveCount(0);

    // -------------------------------------------------------------------------
    // 3. Admin attempts to delete Courier B (OUT_FOR_DELIVERY parcel) -> blocked
    // -------------------------------------------------------------------------
    await adminPage.getByTestId('admin-users-search').fill(courierBEmail);
    const rowB = adminPage.locator('tr', { hasText: courierBEmail });
    await expect(rowB).toBeVisible({ timeout: 10000 });
    await rowB.getByTestId('admin-user-delete-btn').click();

    const delResPromise = adminPage.waitForResponse(
      (r) => r.url().includes('/api/v1/admin/users/') && r.request().method() === 'DELETE',
    );
    await adminPage.getByTestId('admin-user-delete-confirm-btn').click();
    const delRes = await delResPromise;
    expect(delRes.status()).toBe(409);

    // Courier B still exists after closing dialog
    await expect(adminPage.getByRole('dialog')).toContainText(/active|transit|picked up|cannot/i);

    adminGuard.assertNoUnexpectedErrors();
    courierGuard.assertNoUnexpectedErrors();
    dispGuard.assertNoUnexpectedErrors();
  });
});
