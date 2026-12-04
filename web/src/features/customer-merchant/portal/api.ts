import { friendlyApiError } from '@/shared/lib/api-error';

export const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

export class PortalError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type RequestOptions = {
  token?: string | null;
  method?: 'POST' | 'DELETE';
  body?: object;
  idempotencyKey?: string;
  signal?: AbortSignal;
  allowUnwrapped?: boolean;
  acceptPdf?: boolean;
  _retryCount?: number;
};

export async function portalRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: options.acceptPdf ? 'application/pdf, application/json' : 'application/json' });
  if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
  const response = await fetch(apiBase + path, {
    method: options.method,
    body: options.body instanceof FormData ? options.body : options.body && JSON.stringify(options.body),
    signal: options.signal,
    cache: 'no-store',
    headers,
  });
  if (response.status === 204) return undefined as T;
  if (options.acceptPdf && response.ok && response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() === 'application/pdf') {
    return await response.blob() as T;
  }
  if (response.headers.get('Content-Type')?.includes('text/html')) {
    throw new PortalError('SwiftDrop is temporarily unavailable. Please try again later.', 502);
  }

  // Transparent session recovery on 401: attempt silent refresh once if refresh cookie exists
  if (response.status === 401 && !options._retryCount && !path.startsWith('/auth/')) {
    try {
      const refreshRes = await fetch(apiBase + '/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(8000),
      });
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        const newToken = refreshData?.data?.access_token;
        if (newToken) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('swiftdrop:token-refreshed', { detail: refreshData.data }));
          }
          return await portalRequest<T>(path, { ...options, token: newToken, _retryCount: 1 });
        }
      }
    } catch {
      // Refresh attempt failed, continue to throw PortalError below
    }
  }

  const envelope = await response.json().catch(() => null);
  if (!response.ok) {
    let serverMessage: string | undefined;
    if (response.status >= 400 && response.status < 500 && envelope?.error) {
      const details = Array.isArray(envelope.error.details)
        ? envelope.error.details
            .map((d: { field?: string; issue?: string }) =>
              d?.issue ? (d.field ? `${d.field}: ${d.issue}` : d.issue) : '',
            )
            .filter(Boolean)
            .join('; ')
        : '';
      if (details) serverMessage = details;
      else if (typeof envelope.error.message === 'string' && envelope.error.message.trim()) {
        serverMessage = envelope.error.message.trim();
      }
    }
    throw new PortalError(friendlyApiError(response, envelope?.error?.code, serverMessage), response.status);
  }
  if (!envelope || !Object.prototype.hasOwnProperty.call(envelope, 'data')) {
    if (options.allowUnwrapped && envelope && typeof envelope === 'object') return envelope as T;
    throw new PortalError('SwiftDrop could not complete your request. Please try again.', response.status);
  }
  return envelope.data as T;
}

export function errorMessage(error: unknown) {
  return error instanceof PortalError ? error.message : 'Could not reach SwiftDrop. Try again.';
}

export function statusLabel(status: string) {
  const clean = status.toLowerCase().replace(/_/g, ' ').trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : '';
}

const ZONE_LABELS: Record<string, string> = {
  ZONE_COLOMBO_01: 'Colombo Central',
  ZONE_COLOMBO_02: 'Colombo South',
  ZONE_COLOMBO_03: 'Colombo East',
  ZONE_NEGOMBO_01: 'Negombo',
  ZONE_KANDY_01: 'Kandy',
  ZONE_GALLE_01: 'Galle',
  ZONE_AMPARA_01: 'Ampara',
  ZONE_ANURADHAPURA_01: 'Anuradhapura',
  ZONE_BATTICALOA_01: 'Batticaloa',
};

export function formatZoneName(zoneId?: string): string {
  if (!zoneId) return '';
  if (ZONE_LABELS[zoneId]) return ZONE_LABELS[zoneId];
  return zoneId
    .replace(/^ZONE_/, '')
    .replace(/_\d+$/, '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

export function formatVehicleType(vehicle?: string): string {
  if (!vehicle) return '';
  const lower = vehicle.toLowerCase().replace(/_/g, ' ').trim();
  return lower ? lower.charAt(0).toUpperCase() + lower.slice(1) : '';
}

const FAILURE_REASON_LABELS: Record<string, string> = {
  RECIPIENT_UNAVAILABLE: 'Recipient was unavailable at the doorstep',
  CUSTOMER_REQUESTED_RESCHEDULE: 'Customer requested a delivery reschedule',
  ACCESS_RESTRICTED: 'Access to the delivery location was restricted',
  INVALID_ADDRESS: 'Delivery address could not be located',
  REFUSED_BY_RECIPIENT: 'Parcel was refused by the recipient',
  DAMAGED_IN_TRANSIT: 'Parcel reported damaged in transit',
};

export function formatFailureReason(code?: string): string {
  if (!code) return '';
  const key = code.toUpperCase().trim();
  if (key === 'OTHER') return '';
  if (FAILURE_REASON_LABELS[key]) return FAILURE_REASON_LABELS[key];
  return statusLabel(code);
}

export function formatWeightKg(kg: number): string {
  if (!Number.isFinite(kg)) return '—';
  return `${Number(kg.toFixed(2))} kg`;
}

export function extractTrackingNumber(text?: string | null): string | undefined {
  if (!text) return undefined;
  const match = text.toUpperCase().match(/\bSD-\d{8}-[A-Z0-9]{6}\b/);
  return match?.[0];
}
