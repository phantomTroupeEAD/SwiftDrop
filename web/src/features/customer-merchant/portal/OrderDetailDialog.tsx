import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { errorMessage, formatZoneName, portalRequest, statusLabel } from './api';
import { ProofPhotoPreview } from './ProofPhotoPreview';
import { googleMapsPinUrl, hasCoordinates } from '@/shared/lib/google-maps';
import { copyOrderTrackingUrl } from '@/features/merchant/merchantApi';
import { WaybillLabelSheet } from '@/features/merchant/WaybillLabelSheet';

type OrderAddressSnapshot = {
  name: string;
  phone: string;
  address_lines: string[];
  city: string;
  postal_code?: string;
  zone_id: string;
  latitude?: number;
  longitude?: number;
};

type OrderParcelSnapshot = {
  weight_kg: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  description?: string;
};

export type OrderDetail = {
  parcel_id: string;
  tracking_number: string;
  merchant_reference?: string;
  status: string;
  service_level?: string;
  pickup: OrderAddressSnapshot;
  dropoff: OrderAddressSnapshot;
  parcel: OrderParcelSnapshot;
  courier?: {
    name: string;
    vehicle_type: string;
    assigned_at: string;
  };
  delivery?: {
    received_by_name?: string;
    proof_type?: string;
    proof_url?: string;
    delivered_at: string;
  };
  fee: {
    currency: string;
    amount_minor: number;
  };
  created_at: string;
  updated_at?: string;
};

const statusBadgeVariant: Record<string, 'neutral' | 'active' | 'success' | 'warning' | 'error'> = {
  ASSIGNED: 'active',
  PICKED_UP: 'active',
  IN_TRANSIT: 'active',
  OUT_FOR_DELIVERY: 'active',
  DELIVERED: 'success',
  APPROVED: 'success',
  ACTIVE: 'success',
  ATTEMPT_FAILED: 'warning',
  NEEDS_ATTENTION: 'warning',
  RETURNED: 'warning',
  DELIVERY_FAILED: 'error',
  CANCELLED: 'error',
  LOST: 'error',
};

function formatMoney(currency: string, amountMinor: number): string {
  return `${currency || 'LKR'} ${(amountMinor / 100).toFixed(2)}`;
}

function AddressBlock({ label, address }: { label: string; address: OrderAddressSnapshot }) {
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface-subtle p-3.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
          <MapPin className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
          {label}
        </span>
        {address.zone_id && (
          <Badge variant="neutral" className="text-xs">
            {formatZoneName(address.zone_id)}
          </Badge>
        )}
      </div>
      <div className="space-y-1">
        <p className="font-medium text-text">{address.name || '—'}</p>
        {address.phone && (
          <p className="font-mono text-xs tabular-nums text-text-muted">{address.phone}</p>
        )}
        {address.address_lines?.length > 0 && (
          <p className="text-xs text-text-muted">{address.address_lines.join(', ')}</p>
        )}
        <p className="text-xs text-text-muted">
          {[address.city, address.postal_code].filter(Boolean).join(', ') || '—'}
        </p>
        {hasCoordinates(address.latitude, address.longitude) && (
          <a
            href={googleMapsPinUrl(address.latitude!, address.longitude!)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 pt-0.5 font-mono text-xs tabular-nums text-primary hover:underline"
          >
            <span>
              View pin ({address.latitude!.toFixed(5)}, {address.longitude!.toFixed(5)})
            </span>
            <ExternalLink className="size-3" strokeWidth={1.5} aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}

export function OrderDetailDialog({
  parcelId,
  trackingNumber,
  token,
  onClose,
}: {
  parcelId: string;
  trackingNumber: string;
  token: string | null;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<OrderDetail>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showLabel, setShowLabel] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void portalRequest<OrderDetail>(`/merchant/orders/${encodeURIComponent(parcelId)}`, {
      token,
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setDetail(result);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [parcelId, token, attempt]);

  const statusKey = detail?.status?.toUpperCase() ?? '';

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent
          className="flex max-h-dvh w-full max-w-2xl flex-col overflow-hidden p-0"
          data-testid="merchant-order-detail-dialog"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-6 py-4 pr-12">
            <div className="space-y-1">
              <DialogTitle className="font-mono text-lg tabular-nums">
                {detail?.tracking_number || trackingNumber}
              </DialogTitle>
              <DialogDescription className="text-xs text-text-muted">
                {detail
                  ? detail.merchant_reference
                    ? `Order ref ${detail.merchant_reference}, ${detail.service_level || 'Standard'}`
                    : `${detail.service_level || 'Standard'} delivery`
                  : 'Loading order details'}
              </DialogDescription>
            </div>
            {detail && (
              <Badge variant={statusBadgeVariant[statusKey] ?? 'neutral'}>
                {statusLabel(detail.status)}
              </Badge>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {loading ? (
              <div className="space-y-4" role="status" aria-label="Loading order details">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
                <Skeleton className="h-20 w-full" />
              </div>
            ) : error ? (
              <div className="space-y-3">
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-status-error-border bg-status-error-bg px-3.5 py-3 text-sm text-status-error-ink"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  <span>{error}</span>
                </div>
                <Button variant="outline" type="button" onClick={() => setAttempt((c) => c + 1)}>
                  <RefreshCw className="mr-2 size-4" strokeWidth={1.5} aria-hidden="true" />
                  Retry
                </Button>
              </div>
            ) : detail ? (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <AddressBlock label="Pickup" address={detail.pickup} />
                  <AddressBlock label="Delivery" address={detail.dropoff} />
                </div>

                <Separator />

                <div className="space-y-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                    <Package className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                    Parcel and fee
                  </h3>
                  <dl className="grid gap-3 rounded-lg border border-border bg-surface-subtle p-3.5 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs text-text-muted">Weight</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-text">
                        {detail.parcel.weight_kg} kg
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-text-muted">Size (L×W×H)</dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-text">
                        {detail.parcel.length_cm} × {detail.parcel.width_cm} × {detail.parcel.height_cm} cm
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-text-muted">Delivery fee</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-text">
                        {formatMoney(detail.fee.currency, detail.fee.amount_minor)}
                      </dd>
                    </div>
                    {detail.parcel.description && (
                      <div className="sm:col-span-3">
                        <dt className="text-xs text-text-muted">Item</dt>
                        <dd className="mt-0.5 text-text">{detail.parcel.description}</dd>
                      </div>
                    )}
                  </dl>
                </div>

                {detail.courier && (
                  <>
                    <Separator />
                    <div className="space-y-2">
                      <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                        <Truck className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                        Assigned courier
                      </h3>
                      <dl className="grid gap-3 rounded-lg border border-border bg-surface-subtle p-3.5 text-sm sm:grid-cols-2">
                        <div>
                          <dt className="text-xs text-text-muted">Courier</dt>
                          <dd className="mt-0.5 font-medium text-text">{detail.courier.name}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-text-muted">Vehicle</dt>
                          <dd className="mt-0.5 text-text">{detail.courier.vehicle_type}</dd>
                        </div>
                      </dl>
                    </div>
                  </>
                )}

                {detail.delivery && (
                  <>
                    <Separator />
                    <div className="space-y-2">
                      <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                        <CheckCircle2 className="size-3.5 text-status-success-ink" strokeWidth={1.5} aria-hidden="true" />
                        Proof of delivery
                      </h3>
                      <div className="space-y-3 rounded-lg border border-border bg-surface-subtle p-3.5 text-sm">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <p className="text-xs text-text-muted">Received by</p>
                            <p className="mt-0.5 font-medium text-text">
                              {detail.delivery.received_by_name || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-text-muted">Delivered at</p>
                            <p className="mt-0.5 font-mono text-xs tabular-nums text-text">
                              {new Date(detail.delivery.delivered_at).toLocaleString('en-LK')}
                            </p>
                          </div>
                        </div>
                        {detail.delivery.proof_url && (
                          <ProofPhotoPreview
                            proofUrl={detail.delivery.proof_url}
                            proofType={detail.delivery.proof_type}
                            trackingNumber={detail.tracking_number}
                            token={token}
                          />
                        )}
                      </div>
                    </div>
                  </>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5 rounded-full px-4 tp-press"
                      onClick={() => setShowLabel(true)}
                      data-testid="merchant-order-print-label-btn"
                    >
                      <Printer className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                      Print QR label
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 rounded-full px-4 tp-press"
                      onClick={() => {
                        void copyOrderTrackingUrl(detail.tracking_number).then(() => {
                          setCopiedLink(true);
                          setTimeout(() => setCopiedLink(false), 1500);
                        });
                      }}
                    >
                      {copiedLink ? (
                        <Check className="size-3.5 text-status-success-ink" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Copy className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                      )}
                      {copiedLink ? 'Link copied' : 'Copy tracking link'}
                    </Button>
                    <Button asChild variant="ghost" size="sm" className="rounded-full px-3">
                      <Link to={`/portal/tracking/${encodeURIComponent(detail.tracking_number)}`}>
                        Open tracking
                      </Link>
                    </Button>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={onClose}>
                    Close
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {showLabel && detail && (
        <WaybillLabelSheet
          labels={[
            {
              parcelId: detail.parcel_id,
              trackingNumber: detail.tracking_number,
              merchantReference: detail.merchant_reference,
              serviceLevel: detail.service_level,
              feeFormatted: formatMoney(detail.fee.currency, detail.fee.amount_minor),
              pickupName: detail.pickup.name,
              pickupPhone: detail.pickup.phone,
              pickupCity: detail.pickup.city,
              pickupPostal: detail.pickup.postal_code,
              dropoffName: detail.dropoff.name,
              dropoffPhone: detail.dropoff.phone,
              dropoffAddress: detail.dropoff.address_lines?.join(', '),
              dropoffCity: detail.dropoff.city,
              dropoffPostal: detail.dropoff.postal_code,
              dropoffZoneId: detail.dropoff.zone_id,
              weightKg: detail.parcel.weight_kg,
            },
          ]}
          onClose={() => setShowLabel(false)}
        />
      )}
    </>
  );
}
