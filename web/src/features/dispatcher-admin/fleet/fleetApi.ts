// Fleet calls (core-api/internal/dispatch/API.md sections 1 and 2): list couriers with their
// workload, and add a courier profile. ADMIN and DISPATCHER only.

import { request } from '../api';

export type ShiftStatus = 'ON_SHIFT' | 'OFF_SHIFT' | 'ON_BREAK' | 'SUSPENDED';
export type VehicleType = 'MOTORCYCLE' | 'VAN' | 'TRUCK';

export interface CourierLoad {
  user_id: string;
  /** Empty when the API does not send a name. */
  courier_name: string;
  employee_code: string;
  current_zone_id: string;
  /** Parcels the courier carries now, or null when the API does not send it. */
  active_count: number | null;
  max_capacity: number;
  status: ShiftStatus | string;
  vehicle_type: VehicleType | string;
}

export interface CourierCreateInput {
  user_id: string;
  employee_code?: string;
  vehicle_type: VehicleType;
  /** 0 means "use the vehicle's default capacity". */
  max_capacity: number;
  current_zone_id: string;
}

export interface CourierProfile {
  user_id: string;
  employee_code: string;
  vehicle_type: string;
  max_capacity: number;
  status: string;
  current_zone_id: string;
  is_active: boolean;
  created_at: string;
}

/**
 * What GET /dispatch/couriers sends. API.md documents snake_case names with courier_name and
 * active_count. The running endpoint currently returns the domain struct instead (UserID,
 * Vehicle, MaxCapacity, Status, CurrentZoneID, no name and no workload). The screen accepts both,
 * so it works today and keeps working when the endpoint matches its documentation.
 */
type RawCourier = Record<string, unknown>;

function str(raw: RawCourier, ...keys: string[]): string {
  for (const k of keys) if (typeof raw[k] === 'string' && raw[k] !== '') return raw[k] as string;
  return '';
}

function num(raw: RawCourier, ...keys: string[]): number | null {
  for (const k of keys) if (typeof raw[k] === 'number' && Number.isFinite(raw[k])) return raw[k] as number;
  return null;
}

export function normalizeCourier(raw: RawCourier): CourierLoad {
  return {
    user_id: str(raw, 'user_id', 'courier_id', 'UserID'),
    courier_name: str(raw, 'courier_name', 'name', 'CourierName'),
    employee_code: str(raw, 'employee_code', 'EmployeeCode'),
    current_zone_id: str(raw, 'current_zone_id', 'CurrentZoneID'),
    active_count: num(raw, 'active_count', 'active_assignments', 'ActiveCount'),
    max_capacity: num(raw, 'max_capacity', 'MaxCapacity') ?? 0,
    status: str(raw, 'status', 'Status') || 'OFF_SHIFT',
    vehicle_type: str(raw, 'vehicle_type', 'Vehicle', 'VehicleType'),
  };
}

/** The API answers `{"data": null}` for an empty fleet, so that becomes an empty list. */
export async function listCouriers(token: string | null, zoneId?: string): Promise<CourierLoad[]> {
  const q = zoneId ? `?zone_id=${encodeURIComponent(zoneId)}` : '';
  const res = await request<{ data: RawCourier[] | null }>(token, 'GET', `/api/v1/dispatch/couriers${q}`);
  return (res.data ?? []).map(normalizeCourier);
}

export async function overrideCourierShift(
  token: string | null,
  courierId: string,
  targetStatus: 'ON_SHIFT' | 'OFF_SHIFT' | 'ON_BREAK',
): Promise<{ courier_id: string; new_status: string }> {
  const res = await request<{ data: { courier_id: string; new_status: string } }>(
    token,
    'POST',
    '/api/v1/courier/shift',
    { body: { courier_id: courierId, target_status: targetStatus } },
  );
  return res.data;
}

export async function registerCourier(token: string | null, input: CourierCreateInput): Promise<CourierProfile> {
  const res = await request<{ data: CourierProfile }>(token, 'POST', '/api/v1/dispatch/couriers', input);
  return res.data;
}

export interface OnboardCourierInput {
  email: string;
  password: string;
  display_name: string;
  phone?: string;
  employee_code?: string;
  vehicle_type: VehicleType;
  max_capacity: number;
  current_zone_id: string;
}

export async function onboardCourier(token: string | null, input: OnboardCourierInput): Promise<CourierProfile> {
  const res = await request<{ data: CourierProfile }>(token, 'POST', '/api/v1/dispatch/couriers/onboard', input);
  return res.data;
}

export interface CourierCandidate {
  user_id: string;
  display_name: string;
  email: string;
  phone: string;
}

/** Eligible identity users holding the COURIER role without an active fleet profile. */
export async function listCourierCandidates(token: string | null): Promise<CourierCandidate[]> {
  const res = await request<{ data: CourierCandidate[] | null }>(token, 'GET', '/api/v1/dispatch/couriers/candidates');
  return res.data ?? [];
}

export interface ZoneOption {
  id: string;
  code: string;
  name: string;
}

/** Enabled zones, public endpoint (no sign-in), the same list booking forms use. */
export async function listZoneOptions(): Promise<ZoneOption[]> {
  const res = await request<{ data: ZoneOption[] | null }>(null, 'GET', '/api/v1/zones');
  return res.data ?? [];
}

export type CourierParcelCategory = 'ALL' | 'ASSIGNED' | 'DELIVERING' | 'DELIVERED' | 'CANCELLED';

export interface CourierParcelItem {
  parcel_id: string;
  tracking_number: string;
  parcel_status: string;
  assignment_status: string;
  category: Exclude<CourierParcelCategory, 'ALL'>;
  recipient_name: string;
  recipient_city: string;
  weight_kg: number;
  assigned_at: string;
  ended_at?: string | null;
  notes?: string;
}

export interface CourierParcelsSummary {
  assigned: number;
  delivering: number;
  delivered: number;
  cancelled: number;
  total: number;
}

export interface CourierParcelsPage {
  courier: {
    courier_id: string;
    name: string;
    employee_code: string;
    current_zone_id: string;
    active_assignments: number;
    max_capacity: number;
    status: string;
    vehicle_type: string;
  };
  summary: CourierParcelsSummary;
  items: CourierParcelItem[];
  page: number;
  per_page: number;
  total_items: number;
}

export async function getCourierParcels(
  token: string | null,
  courierId: string,
  params: { category?: CourierParcelCategory; q?: string; page?: number; perPage?: number } = {},
): Promise<CourierParcelsPage> {
  const sp = new URLSearchParams();
  if (params.category && params.category !== 'ALL') sp.set('category', params.category);
  if (params.q?.trim()) sp.set('q', params.q.trim());
  if (params.page) sp.set('page', String(params.page));
  if (params.perPage) sp.set('per_page', String(params.perPage));
  const qs = sp.toString();
  const res = await request<{ data: CourierParcelsPage }>(
    token,
    'GET',
    `/api/v1/dispatch/couriers/${encodeURIComponent(courierId)}/parcels${qs ? `?${qs}` : ''}`,
  );
  return res.data;
}
