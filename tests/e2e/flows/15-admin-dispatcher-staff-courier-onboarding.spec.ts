import { expect, type Browser } from '@playwright/test';
import { test } from '../fixtures/authFixtures';
import { TEST_USERS } from '../fixtures/testData';
import { SELECTORS } from '../helpers/selectors';

async function verifyCourierLogin(browser: Browser, email: string, password: string): Promise<void> {
  const courierContext = await browser.newContext({
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    viewport: { width: 375, height: 812 },
  });
  const courierPage = await courierContext.newPage();
  try {
    await courierPage.goto('/auth/login');
    await courierPage.getByTestId(SELECTORS.AUTH.INPUT_EMAIL).fill(email);
    await courierPage.getByTestId(SELECTORS.AUTH.INPUT_PASSWORD).fill(password);
    await courierPage.getByTestId(SELECTORS.AUTH.BTN_LOGIN).click();
    await courierPage.waitForURL(/\/(courier|dashboard)/, { timeout: 15000 });
    await expect(courierPage.getByTestId(SELECTORS.AUTH.AUTH_ERROR_ALERT)).toBeHidden();
  } finally {
    await courierContext.close();
  }
}

/**
 * Flow 15: Admin & Dispatcher Staff / Courier Onboarding
 *
 * 1. Admin logs in, opens /ops/users, creates a new DISPATCHER and a new COURIER
 *    (with auto-generated employee_code returned in the success notice).
 * 2. The newly created DISPATCHER logs in on an isolated browser context, opens
 *    /ops/couriers, and creates another new COURIER in one step.
 * 3. Verifies both newly onboarded couriers appear in the fleet table (/ops/couriers)
 *    with their auto-generated employee codes.
 */
test.describe('Flow 15: Admin & Dispatcher Staff / Courier Onboarding', () => {
  test.setTimeout(90000);

  test('Admin creates Dispatcher & Courier, then new Dispatcher creates another Courier', async ({
    adminPage,
    browser,
  }) => {
    const suffix = Date.now();
    const dispatcherEmail = `e2e.dispatcher.${suffix}@swiftdrop.local`;
    const dispatcherPassword = 'DispatcherPass123!';
    const dispatcherName = `E2E Dispatcher ${suffix}`;

    const adminCourierEmail = `e2e.courier.admin.${suffix}@swiftdrop.local`;
    const adminCourierPassword = 'CourierPass123!';
    const adminCourierName = `E2E Courier Admin ${suffix}`;

    const dispCourierEmail = `e2e.courier.disp.${suffix}@swiftdrop.local`;
    const dispCourierPassword = 'CourierPass123!';
    const dispCourierName = `E2E Courier Disp ${suffix}`;

    // =========================================================================
    // STEP 1: Login as Admin and navigate to /ops/users
    // =========================================================================
    await adminPage.goto('/auth/login');
    await adminPage.getByTestId(SELECTORS.AUTH.INPUT_EMAIL).fill(TEST_USERS.ADMIN.email);
    await adminPage.getByTestId(SELECTORS.AUTH.INPUT_PASSWORD).fill(TEST_USERS.ADMIN.password);
    await adminPage.getByTestId(SELECTORS.AUTH.BTN_LOGIN).click();
    await adminPage.waitForURL(/\/(ops|admin|dashboard)/);

    await adminPage.goto('/ops/users');
    await expect(adminPage.getByTestId('admin-users-add-btn')).toBeVisible();

    // =========================================================================
    // STEP 2: Admin creates a new DISPATCHER
    // =========================================================================
    await adminPage.getByTestId('admin-users-add-btn').click();
    const createDialog = adminPage.getByTestId('admin-user-create-dialog');
    await expect(createDialog).toBeVisible();

    await adminPage.getByTestId('admin-user-create-role').click();
    await adminPage.getByRole('option', { name: /^DISPATCHER/ }).click();

    await adminPage.getByTestId('admin-user-create-name').fill(dispatcherName);
    await adminPage.getByTestId('admin-user-create-email').fill(dispatcherEmail);
    await adminPage.getByTestId('admin-user-create-phone').fill('+94771234561');
    await adminPage.getByTestId('admin-user-create-password').fill(dispatcherPassword);
    await adminPage.getByTestId('admin-user-create-save-btn').click();

    await expect(createDialog).toBeHidden({ timeout: 10000 });
    await expect(adminPage.getByTestId('ops-notice')).toContainText(dispatcherEmail);

    // =========================================================================
    // STEP 3: Admin creates a new COURIER (with fleet profile, auto employee_code)
    // =========================================================================
    await adminPage.getByTestId('admin-users-add-btn').click();
    await expect(createDialog).toBeVisible();

    await adminPage.getByTestId('admin-user-create-role').click();
    await adminPage.getByRole('option', { name: /^COURIER/ }).click();

    await adminPage.getByTestId('admin-user-create-name').fill(adminCourierName);
    await adminPage.getByTestId('admin-user-create-email').fill(adminCourierEmail);
    await adminPage.getByTestId('admin-user-create-phone').fill('+94771234562');
    await adminPage.getByTestId('admin-user-create-password').fill(adminCourierPassword);

    await adminPage.getByTestId('admin-user-create-zone').click();
    await adminPage.locator('[role="option"]').first().click();

    await adminPage.getByTestId('admin-user-create-save-btn').click();
    await expect(createDialog).toBeHidden({ timeout: 10000 });

    const adminNotice = adminPage.getByTestId('ops-notice');
    await expect(adminNotice).toContainText(/CR-\d+/);
    await expect(adminNotice).toContainText(adminCourierEmail);

    // Verify Admin-created courier can log in immediately
    await verifyCourierLogin(browser, adminCourierEmail, adminCourierPassword);

    // =========================================================================
    // STEP 4: Login as the newly created DISPATCHER in a fresh context
    // =========================================================================
    const dispContext = await browser.newContext({
      baseURL: process.env.BASE_URL || 'http://localhost:3000',
      viewport: { width: 1440, height: 900 },
    });
    const dispPage = await dispContext.newPage();

    try {
      await dispPage.goto('/auth/login');
      await dispPage.getByTestId(SELECTORS.AUTH.INPUT_EMAIL).fill(dispatcherEmail);
      await dispPage.getByTestId(SELECTORS.AUTH.INPUT_PASSWORD).fill(dispatcherPassword);
      await dispPage.getByTestId(SELECTORS.AUTH.BTN_LOGIN).click();
      await dispPage.waitForURL(/\/(ops|dispatcher|dashboard)/);

      // =======================================================================
      // STEP 5: Dispatcher opens /ops/couriers and creates another COURIER
      // =======================================================================
      await dispPage.goto('/ops/couriers');
      await expect(dispPage.getByTestId('fleet-add-btn')).toBeVisible();

      await dispPage.getByTestId('fleet-add-btn').click();
      const fleetDialog = dispPage.getByTestId('fleet-add-dialog');
      await expect(fleetDialog).toBeVisible();

      await dispPage.getByTestId('fleet-add-name').fill(dispCourierName);
      await dispPage.getByTestId('fleet-add-email').fill(dispCourierEmail);
      await dispPage.getByTestId('fleet-add-phone').fill('+94771234563');
      await dispPage.getByTestId('fleet-add-password').fill(dispCourierPassword);

      await dispPage.getByTestId('fleet-add-zone').click();
      await dispPage.locator('[role="option"]').first().click();

      await dispPage.getByTestId('fleet-add-save-btn').click();
      await expect(fleetDialog).toBeHidden({ timeout: 10000 });

      const dispNotice = dispPage.getByTestId('ops-notice');
      await expect(dispNotice).toContainText(/CR-\d+/);
      await expect(dispNotice).toContainText(dispCourierEmail);

      // Both couriers appear in the fleet table
      const fleetTable = dispPage.getByTestId('fleet-table');
      await expect(fleetTable).toContainText(adminCourierName);
      await expect(fleetTable).toContainText(dispCourierName);

      // Verify Dispatcher-created courier can log in immediately
      await verifyCourierLogin(browser, dispCourierEmail, dispCourierPassword);
    } finally {
      await dispContext.close();
    }
  });
});
