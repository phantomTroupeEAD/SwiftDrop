// Admin pricing rules (Member 2 owns the backend, Member 7 the screen).
//
// What the server has today (core-api/internal/pricing, GET only):
//   GET    /api/v1/admin/pricing-rules?page&per_page&origin_zone_id&destination_zone_id&is_active   ADMIN
// What it does not have yet, so the screen cannot change prices on live data:
//   POST   /api/v1/admin/pricing-rules                       (Idempotency-Key) -> 201 rule
//   PUT    /api/v1/admin/pricing-rules/{id}                  { expected_version, base_fee_cents, per_kg_rate_cents, effective_from, effective_until } -> new version
//   DELETE /api/v1/admin/pricing-rules/{id}?expected_version -> the rule, now inactive, new version
//
// The list is read from the real endpoint. Writes are never faked on live data: before showing Add,
// Change and Deactivate the screen checks writesAvailable (build flag VITE_PRICING_WRITES), so
// the buttons appear once Member 2 ships the endpoints in this shape and the flag is turned on. If the server has
// no pricing endpoint at all (404 or 405 on the list), the screen switches to an in-memory SAMPLE
// API and says so.
//
// Money is integer LKR cents. The screen never calculates a price; quotes come from
// POST /api/v1/pricing/quotes.

import { ApiError, request } from '../api';
import type { PageMeta } from '../admin-console/consoleApi';
import { mockPricing } from './mockPricingApi';

export interface PricingRule {
  id: string;
  version: number;
  origin_zone_id: string;
  destination_zone_id: string;
  base_fee_cents: number;
  per_kg_rate_cents: number;
  effective_from: string;
  effective_until: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /** Sent by the live list; not used by this screen yet. */
  base_weight_kg?: number;
  max_weight_kg?: number;
  currency?: string;
}

export interface RuleInput {
  origin_zone_id: string;
  destination_zone_id: string;
  base_fee_cents: number;
  per_kg_rate_cents: number;
  effective_from: string;
  effective_until: string | null;
}

export type RuleChange = Omit<RuleInput, 'origin_zone_id' | 'destination_zone_id'>;

export interface PricingPage {
  rows: PricingRule[];
  meta: PageMeta;
}

export interface PricingFilter {
  origin?: string;
  destination?: string;
  /** 'true', 'false' or undefined for both. */
  active?: string;
}

export type Backend = 'real' | 'sample';

let backend: Backend | null = null;

/** Which API the screen is using right now. null until the first list call. */
export function currentBackend(): Backend | null {
  return backend;
}

/** The route does not exist on the server (an unknown path answers 404 or 405 without the error envelope). */
function routeMissing(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 405) && err.code === 'HTTP_ERROR';
}

const BASE = '/api/v1/admin/pricing-rules';

export async function listRules(token: string | null, page: number, perPage: number, filter: PricingFilter = {}): Promise<PricingPage> {
  if (backend !== 'sample') {
    try {
      const q = new URLSearchParams({ page: String(page), per_page: String(perPage) });
      if (filter.origin) q.set('origin_zone_id', filter.origin);
      if (filter.destination) q.set('destination_zone_id', filter.destination);
      if (filter.active) q.set('is_active', filter.active);
      const res = await request<{ data: PricingRule[] | null; meta: PageMeta }>(token, 'GET', `${BASE}?${q.toString()}`);
      backend = 'real';
      return { rows: res.data ?? [], meta: res.meta };
    } catch (err) {
      if (!routeMissing(err)) throw err;
      backend = 'sample';
    }
  }
  return mockPricing.list({ page, perPage, ...filter });
}

/**
 * Whether rules can be added, changed or deactivated right now. The sample API always can. On live
 * data the server only has GET /admin/pricing-rules today (core-api/internal/pricing/API.md, "Deferred"),
 * so writes stay off unless the build sets VITE_PRICING_WRITES=true once those routes exist.
 * This used to probe the server with POST/PUT/DELETE requests on every load, which put 405/404
 * errors in the console and network tab of every admin who opened the page.
 */
export function writesAvailable(): Promise<boolean> {
  if (backend === 'sample') return Promise.resolve(true);
  return Promise.resolve(import.meta.env.VITE_PRICING_WRITES === 'true');
}

function notAvailable(): ApiError {
  return new ApiError(405, 'NOT_AVAILABLE', "The server can't change pricing rules yet. Ask Member 2 to add the create, change and deactivate endpoints.");
}

export async function createRule(token: string | null, input: RuleInput, idempotencyKey: string): Promise<PricingRule> {
  if (backend === 'sample') return mockPricing.create(input);
  try {
    const res = await request<{ data: PricingRule }>(token, 'POST', BASE, input, idempotencyKey);
    return res.data;
  } catch (err) {
    if (routeMissing(err)) throw notAvailable();
    throw err;
  }
}

export async function updateRule(token: string | null, id: string, expectedVersion: number, change: RuleChange): Promise<PricingRule> {
  if (backend === 'sample') return mockPricing.update(id, expectedVersion, change);
  try {
    const res = await request<{ data: PricingRule }>(token, 'PUT', `${BASE}/${encodeURIComponent(id)}`, { expected_version: expectedVersion, ...change });
    return res.data;
  } catch (err) {
    if (routeMissing(err)) throw notAvailable();
    throw err;
  }
}

export async function deactivateRule(token: string | null, id: string, expectedVersion: number): Promise<PricingRule> {
  if (backend === 'sample') return mockPricing.deactivate(id, expectedVersion);
  try {
    const res = await request<{ data: PricingRule }>(token, 'DELETE', `${BASE}/${encodeURIComponent(id)}?expected_version=${expectedVersion}`);
    return res.data;
  } catch (err) {
    if (routeMissing(err)) throw notAvailable();
    throw err;
  }
}
