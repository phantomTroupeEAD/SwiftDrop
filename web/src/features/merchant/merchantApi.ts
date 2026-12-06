import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '@/app/providers/QueryProvider';
import { portalRequest } from '@/features/customer-merchant/portal/api';

export type MerchantAddress = {
  line1: string;
  line2?: string;
  city: string;
  postal_code?: string;
  country: string;
};

export type MerchantProfile = {
  merchant_id: string;
  business_name: string;
  status: string;
  contact_email?: string;
  contact_phone?: string;
  address?: MerchantAddress;
  created_at?: string;
};

export type MerchantOrder = {
  parcel_id: string;
  tracking_number: string;
  merchant_reference?: string;
  status: string;
  service_level?: string;
  recipient_name?: string;
  dropoff_city?: string;
  origin_zone_id?: string;
  destination_zone_id?: string;
  fee?: {
    currency: string;
    amount_minor: number;
  };
  created_at: string;
};

export type MerchantApiKey = {
  key_id: string;
  label: string;
  key_prefix: string;
  status: string;
  scopes?: string[];
  created_at?: string;
  expires_at?: string | null;
  revoked_at?: string | null;
  last_used_at?: string | null;
};

export type MerchantWebhook = {
  webhook_id: string;
  url: string;
  enabled: boolean;
  events: string[];
  secret_last4?: string;
  created_at?: string;
  updated_at?: string;
};

export type WebhookEventType = {
  event_type: string;
  description: string;
};

export type CreateMerchantOrderInput = {
  merchant_reference?: string;
  service_level: 'STANDARD' | 'EXPRESS';
  pickup: {
    name: string;
    phone: string;
    address_lines: string[];
    city: string;
    postal_code?: string;
    zone_id: string;
    latitude?: number;
    longitude?: number;
  };
  dropoff: {
    name: string;
    phone: string;
    address_lines: string[];
    city: string;
    postal_code?: string;
    zone_id: string;
    latitude?: number;
    longitude?: number;
  };
  parcel: {
    weight_kg: number;
    length_cm: number;
    width_cm: number;
    height_cm: number;
    description: string;
  };
};

export type CreatedMerchantOrder = {
  parcel_id: string;
  tracking_number: string;
  merchant_reference?: string;
  status: string;
  fee?: {
    currency: string;
    amount_minor: number;
  };
  created_at: string;
};

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function normalizeSriLankanPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return '';
  if (/^0[1-9]\d{8}$/.test(cleaned)) return `+94${cleaned.slice(1)}`;
  if (/^94[1-9]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^[1-9]\d{8}$/.test(cleaned)) return `+94${cleaned}`;
  return cleaned;
}

export function formatLkr(amountMinor?: number, currency = 'LKR'): string {
  if (typeof amountMinor !== 'number') return '—';
  return `${currency || 'LKR'} ${(amountMinor / 100).toFixed(2)}`;
}

export function copyOrderTrackingUrl(trackingNumber: string): Promise<void> {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://swiftdrop.work';
  const url = `${origin}/track/${encodeURIComponent(trackingNumber)}`;
  return navigator.clipboard.writeText(url);
}

export function useMerchantProfile(token: string | null) {
  return useQuery({
    queryKey: ['merchant-profile', token],
    enabled: Boolean(token),
    staleTime: 60_000,
    queryFn: ({ signal }) => portalRequest<MerchantProfile>('/merchants/me', { token, signal }),
  });
}

export function useMerchantOrders(token: string | null) {
  return useQuery({
    queryKey: ['parcels', 'merchant', token],
    enabled: Boolean(token),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const rows = await portalRequest<MerchantOrder[] | null>('/merchant/orders', { token, signal });
      return Array.isArray(rows) ? rows : [];
    },
  });
}

export function useCreateMerchantOrder(token: string | null) {
  return useMutation({
    mutationFn: ({
      payload,
      idempotencyKey,
    }: {
      payload: CreateMerchantOrderInput;
      idempotencyKey: string;
    }) =>
      portalRequest<CreatedMerchantOrder>('/merchant/orders', {
        method: 'POST',
        token,
        idempotencyKey,
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['parcels', 'merchant'] });
    },
  });
}

export function useMerchantApiKeys(token: string | null) {
  return useQuery({
    queryKey: ['merchant-api-keys', token],
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const rows = await portalRequest<MerchantApiKey[] | null>('/merchants/me/api-keys', { token, signal });
      return Array.isArray(rows) ? rows : [];
    },
  });
}

export function useCreateApiKey(token: string | null) {
  return useMutation({
    mutationFn: (body: { label: string; scopes: string[]; expires_at?: string }) =>
      portalRequest<{ api_key?: string; plaintext_key?: string }>('/merchants/me/api-keys', {
        method: 'POST',
        token,
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['merchant-api-keys'] });
    },
  });
}

export function useRevokeApiKey(token: string | null) {
  return useMutation({
    mutationFn: (keyId: string) =>
      portalRequest<void>(`/merchants/me/api-keys/${encodeURIComponent(keyId)}`, {
        method: 'DELETE',
        token,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['merchant-api-keys'] });
    },
  });
}

export function useMerchantWebhooks(token: string | null) {
  return useQuery({
    queryKey: ['merchant-webhooks', token],
    enabled: Boolean(token),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const rows = await portalRequest<MerchantWebhook[] | null>('/merchants/me/webhooks', { token, signal });
      return Array.isArray(rows) ? rows : [];
    },
  });
}

export function useWebhookEventTypes(token: string | null) {
  return useQuery({
    queryKey: ['merchant-webhook-events', token],
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const rows = await portalRequest<WebhookEventType[] | null>('/merchants/webhook-event-types', {
        token,
        signal,
      });
      return Array.isArray(rows) ? rows : [];
    },
  });
}

export function useCreateWebhook(token: string | null) {
  return useMutation({
    mutationFn: (body: { url: string; events: string[] }) =>
      portalRequest<{ signing_secret: string }>('/merchants/me/webhooks', {
        method: 'POST',
        token,
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['merchant-webhooks'] });
    },
  });
}

export function useDeleteWebhook(token: string | null) {
  return useMutation({
    mutationFn: (webhookId: string) =>
      portalRequest<void>(`/merchants/me/webhooks/${encodeURIComponent(webhookId)}`, {
        method: 'DELETE',
        token,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['merchant-webhooks'] });
    },
  });
}
