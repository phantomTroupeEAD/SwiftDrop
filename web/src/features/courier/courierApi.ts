import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '@/app/providers/QueryProvider';
import { extractTrackingNumber, portalRequest } from '@/features/customer-merchant/portal/api';

export type CourierTask = {
  parcel_id: string;
  tracking_number: string;
  current_status: string;
  destination_zone?: string;
  recipient_name: string;
  recipient_phone: string;
  delivery_street: string;
  delivery_city: string;
  delivery_postal_code?: string;
  delivery_latitude?: number;
  delivery_longitude?: number;
  fallback_latitude?: number;
  fallback_longitude?: number;
  weight_kg?: number;
  handling_instructions?: string;
  attempt_count?: number;
  assigned_at?: string;
};

export type AttemptRecord = {
  attempt_id?: string;
  id?: string;
  attempt_number: number;
  outcome: string;
  failure_reason_code?: string;
  reason_code?: string;
  notes?: string;
  proof_type?: string;
  proof_attachment_url?: string;
  received_by_name?: string;
  attempted_at: string;
};

export type DeliveryHistory = {
  parcel_id: string;
  current_status: string;
  attempt_count: number;
  attempts: AttemptRecord[];
};

export const FAILURE_REASONS = [
  'RECIPIENT_UNAVAILABLE',
  'CUSTOMER_REQUESTED_RESCHEDULE',
  'ACCESS_RESTRICTED',
  'INVALID_ADDRESS',
  'REFUSED_BY_RECIPIENT',
  'DAMAGED_IN_TRANSIT',
  'OTHER',
] as const;

export function extractTrackingFromQr(raw: string): string | undefined {
  return extractTrackingNumber(raw);
}

export function formatAssignedAge(iso?: string): string {
  if (!iso) return '';
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 0) return '';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function useCourierShift(token: string | null) {
  return useQuery({
    queryKey: ['courier-shift', token],
    enabled: Boolean(token),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      try {
        const res = await portalRequest<{ new_status?: string }>('/courier/shift', { token, signal });
        return res?.new_status || 'OFF_SHIFT';
      } catch {
        return 'OFF_SHIFT';
      }
    },
  });
}

export function useCourierManifest(token: string | null) {
  return useQuery({
    queryKey: ['courier-manifest', token],
    enabled: Boolean(token),
    staleTime: 20_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const res = await portalRequest<CourierTask[] | null>('/courier/parcels', { token, signal });
      return Array.isArray(res) ? res : [];
    },
  });
}

export function useToggleShift(token: string | null) {
  return useMutation({
    mutationFn: async (targetStatus: 'ON_SHIFT' | 'OFF_SHIFT') =>
      portalRequest<{ new_status: string }>('/courier/shift', {
        method: 'POST',
        token,
        body: { target_status: targetStatus },
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['courier-shift', token], data.new_status);
      void queryClient.invalidateQueries({ queryKey: ['courier-manifest'] });
    },
  });
}

export function useStartRun(token: string | null) {
  return useMutation({
    mutationFn: async (parcelId: string) =>
      portalRequest(`/courier/parcels/${encodeURIComponent(parcelId)}/start-run`, {
        method: 'POST',
        token,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['courier-manifest'] });
    },
  });
}

export function useStartBatchRun(token: string | null) {
  return useMutation({
    mutationFn: async (parcelIds: string[]) =>
      portalRequest('/courier/runs/start-batch', {
        method: 'POST',
        token,
        body: { parcel_ids: parcelIds },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['courier-manifest'] });
    },
  });
}

export async function fetchDeliveryHistory(parcelId: string, token: string | null): Promise<DeliveryHistory> {
  return portalRequest<DeliveryHistory>(`/deliveries/parcels/${encodeURIComponent(parcelId)}`, { token });
}
