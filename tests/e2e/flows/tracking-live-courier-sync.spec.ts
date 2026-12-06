import { test, expect } from '../fixtures/authFixtures';
import { SELECTORS, testId } from '../helpers/selectors';

/**
 * Live Courier Assignment Sync on Customer Tracking Portal
 *
 * Verifies that when an authenticated customer is watching /portal/tracking/:trackingNumber,
 * an incoming SSE status_update triggers both the tracking snapshot AND parcel detail
 * (assigned courier name, vehicle, and clickable tel: phone link) to update automatically
 * without a manual page reload.
 */

test.describe('Customer Portal Live Tracking & Courier Assignment Sync', () => {
  test('automatically reveals assigned courier details and tel: link via SSE without page reload', async ({
    customerPage,
  }) => {
    const trackingNumber = 'SD-20261206-LIVE01';
    const parcelId = 'parcel-live-01';
    let courierAssigned = false;

    await customerPage.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            access_token: 'mock-customer-jwt-token',
            user: {
              id: 'c0010000-0000-0000-0000-000000000001',
              email: 'customer@swiftdrop.io',
              role: 'CUSTOMER',
              full_name: 'Devinda Perera',
            },
          },
        }),
      });
    });

    await customerPage.route('**/api/v1/parcels?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [
              {
                id: parcelId,
                tracking_number: trackingNumber,
                status: courierAssigned ? 'ASSIGNED' : 'CREATED',
                recipient_name: 'Nimali Silva',
                dropoff_city: 'Colombo',
              },
            ],
          },
        }),
      });
    });

    await customerPage.route(`**/api/v1/tracking/${trackingNumber}`, async (route) => {
      const milestones = [
        {
          status: 'CREATED',
          timestamp: '2026-12-06T09:00:00Z',
          actor_role: 'CUSTOMER',
        },
      ];
      if (courierAssigned) {
        milestones.push({
          status: 'ASSIGNED',
          timestamp: '2026-12-06T09:05:00Z',
          actor_role: 'DISPATCHER',
        });
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            tracking_number: trackingNumber,
            parcel_id: parcelId,
            status: courierAssigned ? 'ASSIGNED' : 'CREATED',
            destination: {
              city: 'Colombo',
              postal_code: '00300',
              zone_id: 'ZONE_COLOMBO_01',
            },
            milestones,
          },
        }),
      });
    });

    await customerPage.route(`**/api/v1/parcels/${parcelId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: parcelId,
            tracking_number: trackingNumber,
            recipient_name: 'Nimali Silva',
            recipient_phone: '+94770001122',
            delivery_fee_cents: 45000,
            currency: 'LKR',
            origin_zone_id: 'ZONE_COLOMBO_01',
            destination_zone_id: 'ZONE_COLOMBO_02',
            service_level: 'STANDARD',
            weight: { actual_kg: 1.5, volumetric_kg: 1.0, chargeable_kg: 1.5 },
            dimensions: { length_cm: 20, width_cm: 15, height_cm: 10 },
            pickup: {
              contact_name: 'Devinda Perera',
              contact_phone: '+94770009988',
              address_line1: '10 Galle Road',
              city: 'Colombo',
              zone_id: 'ZONE_COLOMBO_01',
            },
            dropoff: {
              contact_name: 'Nimali Silva',
              contact_phone: '+94770001122',
              address_line1: '25 Duplication Road',
              city: 'Colombo',
              zone_id: 'ZONE_COLOMBO_02',
            },
            status: courierAssigned ? 'ASSIGNED' : 'CREATED',
            attempt_count: 0,
            max_attempts: 3,
            ...(courierAssigned
              ? {
                  courier: {
                    name: 'Kasun Perera',
                    vehicle_type: 'MOTORBIKE',
                    phone: '+94771234567',
                    assigned_at: '2026-12-06T09:05:00Z',
                  },
                }
              : {}),
            created_at: '2026-12-06T09:00:00Z',
          },
        }),
      });
    });

    await customerPage.route(`**/api/v1/tracking/public/${trackingNumber}/stream`, async (route) => {
      if (!courierAssigned) {
        await route.fulfill({
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
          },
          body: ': connected\n\n',
        });
        return;
      }

      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        body: `id: evt-assigned-1\nevent: status_update\ndata: {"tracking_number":"${trackingNumber}","status":"ASSIGNED"}\n\n`,
      });
    });

    await customerPage.goto(`/portal/tracking/${trackingNumber}`);

    // Initial state: parcel is CREATED, awaiting courier assignment
    await expect(customerPage.locator(testId(SELECTORS.TRACKING.STATUS_BADGE))).toContainText(/created/i);
    await expect(customerPage.getByText('Awaiting courier assignment.')).toBeVisible();
    await expect(customerPage.getByText('Kasun Perera')).not.toBeVisible();

    // Simulate dispatcher assigning a courier in the background while customer stays on page
    courierAssigned = true;

    // Without reloading, SSE triggers snapshot + parcel detail refresh and reveals courier + phone link
    await expect(customerPage.locator(testId(SELECTORS.TRACKING.STATUS_BADGE))).toContainText(/assigned/i, {
      timeout: 15000,
    });
    await expect(customerPage.getByText('Kasun Perera')).toBeVisible();
    await expect(customerPage.locator('a[href="tel:+94771234567"]')).toBeVisible();
    await expect(customerPage.locator('a[href="tel:+94771234567"]')).toContainText('+94771234567');
  });
});
