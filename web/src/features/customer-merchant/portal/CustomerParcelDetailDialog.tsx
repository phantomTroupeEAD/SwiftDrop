import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ExternalLink, MapPin, Package, Printer, Receipt as ReceiptIcon, RefreshCw, Truck } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { errorMessage, PortalError, portalRequest, statusLabel } from './api';
import { ProofPhotoPreview } from './ProofPhotoPreview';

type ParcelReceipt = {
  receipt_number: string;
  parcel_id?: string;
  tracking_number?: string;
  booking_date?: string;
  customer_name?: string;
  service_level?: string;
  financial_summary: {
    currency?: string;
    price_cents?: number;
    total_fee_formatted: string;
    pricing_rule_id?: string;
    pricing_rule_version?: number;
  };
  package_summary?: {
    chargeable_weight_kg?: number;
    origin_zone?: string;
    destination_zone?: string;
  };
  payment_status: string;
  barcode?: string;
};

type AddressSnapshot = {
  contact_name: string;
  contact_phone: string;
  address_line1: string;
  address_line2?: string;
  city: string;
  postal_code?: string;
  zone_id: string;
  instructions?: string;
};

type CustomerParcelDetail = {
  id: string;
  tracking_number: string;
  recipient_name: string;
  recipient_phone: string;
  delivery_fee_cents: number;
  currency: string;
  origin_zone_id: string;
  destination_zone_id: string;
  service_level: string;
  weight: {
    actual_kg: number;
    volumetric_kg: number;
    chargeable_kg: number;
  };
  dimensions: {
    length_cm: number;
    width_cm: number;
    height_cm: number;
  };
  pickup: AddressSnapshot;
  dropoff: AddressSnapshot;
  item_description?: string;
  special_instructions?: string;
  status: string;
  attempt_count: number;
  max_attempts: number;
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
  created_at: string;
  updated_at?: string;
};

const statusBadgeVariant: Record<string, 'neutral' | 'active' | 'success' | 'warning' | 'error'> = {
  ASSIGNED: 'active',
  PICKED_UP: 'active',
  IN_TRANSIT: 'active',
  OUT_FOR_DELIVERY: 'active',
  DELIVERED: 'success',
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

function ParcelAddressCard({
  label,
  address,
  fallbackZone,
}: {
  label: string;
  address: AddressSnapshot;
  fallbackZone: string;
}) {
  const street = [address.address_line1, address.address_line2].filter(Boolean).join(', ');
  const zoneId = address.zone_id || fallbackZone;

  return (
    <div className="space-y-2 rounded-sm border border-border bg-surface-subtle p-3.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          {label}
        </span>
        {zoneId && (
          <Badge variant="neutral" className="font-mono text-xs">
            {zoneId}
          </Badge>
        )}
      </div>
      <div className="space-y-1">
        <p className="font-medium text-text">{address.contact_name || '—'}</p>
        {address.contact_phone && (
          <p className="font-mono text-xs tabular-nums text-text-muted">{address.contact_phone}</p>
        )}
        {street && <p className="text-xs text-text-muted">{street}</p>}
        <p className="text-xs text-text-muted">
          {[address.city, address.postal_code].filter(Boolean).join(' · ') || '—'}
        </p>
        {address.instructions && (
          <p className="pt-1 text-xs text-text-muted">Note: {address.instructions}</p>
        )}
      </div>
    </div>
  );
}

export function CustomerParcelDetailDialog({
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
  const [detail, setDetail] = useState<CustomerParcelDetail>();
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<ParcelReceipt>();
  const [receiptError, setReceiptError] = useState('');
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void portalRequest<CustomerParcelDetail>(`/parcels/${encodeURIComponent(parcelId)}`, {
      token,
      signal: controller.signal,
    })
      .then(result => {
        if (!controller.signal.aborted) setDetail(result);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [parcelId, token, attempt]);

  async function handleDownloadReceipt() {
    if (downloadingReceipt) return;
    setDownloadingReceipt(true);
    setReceiptError('');
    try {
      const result = await portalRequest<ParcelReceipt | Blob>(`/parcels/${encodeURIComponent(parcelId)}/receipt`, {
        token,
        acceptPdf: true,
        allowUnwrapped: true,
      });
      if (result instanceof Blob) {
        const url = URL.createObjectURL(result);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `swiftdrop-receipt-${detail?.tracking_number || trackingNumber}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        return;
      }
      if (!result?.receipt_number || !result.financial_summary?.total_fee_formatted) {
        setReceiptError('The server did not return a complete receipt.');
        return;
      }
      setReceipt(result);
    } catch (cause) {
      setReceiptError(
        cause instanceof PortalError && cause.status === 404
          ? 'An official receipt is currently unavailable for this booking.'
          : errorMessage(cause),
      );
    } finally {
      setDownloadingReceipt(false);
    }
  }

  const statusKey = detail?.status?.toUpperCase() ?? '';

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent
        className="flex max-h-dvh w-full max-w-2xl flex-col overflow-hidden p-0"
        data-testid="customer-parcel-detail-dialog"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-6 py-4 pr-12">
          <div className="space-y-1">
            <DialogTitle className="font-mono text-lg tabular-nums">
              {detail?.tracking_number || trackingNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-text-muted">
              {detail
                ? `${detail.service_level || 'STANDARD'} · Attempts ${detail.attempt_count}/${detail.max_attempts}`
                : 'Loading parcel details…'}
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
          <div className="space-y-4" role="status" aria-label="Loading parcel details">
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
              className="flex items-start gap-2.5 rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-3 text-sm text-status-error-ink"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <Button variant="outline" type="button" onClick={() => setAttempt(c => c + 1)}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <ParcelAddressCard
                label="Pickup"
                address={detail.pickup}
                fallbackZone={detail.origin_zone_id}
              />
              <ParcelAddressCard
                label="Dropoff"
                address={detail.dropoff}
                fallbackZone={detail.destination_zone_id}
              />
            </div>

            <Separator />

            <div className="space-y-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                Parcel &amp; Fee
              </h3>
              <dl className="grid gap-3 rounded-sm border border-border bg-surface-subtle p-3.5 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-text-muted">Chargeable weight</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-text">
                    {detail.weight.chargeable_kg} kg
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">Dimensions (L×W×H)</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-text">
                    {detail.dimensions.length_cm} × {detail.dimensions.width_cm} × {detail.dimensions.height_cm} cm
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-text-muted">Delivery fee</dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-text">
                    {formatMoney(detail.currency, detail.delivery_fee_cents)}
                  </dd>
                </div>
                {detail.item_description && (
                  <div className="sm:col-span-3">
                    <dt className="text-xs text-text-muted">Description</dt>
                    <dd className="mt-0.5 text-text">{detail.item_description}</dd>
                  </div>
                )}
                {detail.special_instructions && (
                  <div className="sm:col-span-3">
                    <dt className="text-xs text-text-muted">Special instructions</dt>
                    <dd className="mt-0.5 text-text">{detail.special_instructions}</dd>
                  </div>
                )}
              </dl>
            </div>

            <Separator />

            <div className="space-y-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                Courier &amp; Delivery
              </h3>
              {detail.courier ? (
                <dl className="grid gap-3 rounded-sm border border-border bg-surface-subtle p-3.5 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-text-muted">Assigned courier</dt>
                    <dd className="mt-0.5 font-medium text-text">{detail.courier.name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">Vehicle</dt>
                    <dd className="mt-0.5">
                      <Badge variant="neutral" className="font-mono text-xs">
                        {detail.courier.vehicle_type}
                      </Badge>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-muted">Assigned at</dt>
                    <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                      {new Date(detail.courier.assigned_at).toLocaleString('en-LK')}
                    </dd>
                  </div>
                  {detail.delivery && (
                    <>
                      <div>
                        <dt className="inline-flex items-center gap-1 text-xs text-text-muted">
                          <CheckCircle2 className="h-3 w-3 text-status-success-ink" aria-hidden="true" />
                          Received by
                        </dt>
                        <dd className="mt-0.5 font-medium text-text">
                          {detail.delivery.received_by_name || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-text-muted">Proof type</dt>
                        <dd className="mt-0.5 font-mono text-xs text-text">
                          {detail.delivery.proof_type || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-text-muted">Delivered at</dt>
                        <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                          {new Date(detail.delivery.delivered_at).toLocaleString('en-LK')}
                        </dd>
                      </div>
                      {detail.delivery.proof_url && (
                        <div className="sm:col-span-3 pt-1">
                          <ProofPhotoPreview
                            proofUrl={detail.delivery.proof_url}
                            proofType={detail.delivery.proof_type}
                            trackingNumber={detail.tracking_number}
                            token={token}
                          />
                        </div>
                      )}
                    </>
                  )}
                </dl>
              ) : (
                <p className="rounded-sm border border-border bg-surface-subtle px-3.5 py-2.5 text-xs text-text-muted">
                  {statusKey === 'CREATED'
                    ? 'Awaiting courier assignment.'
                    : 'Courier details are unavailable for this shipment status.'}
                </p>
              )}
            </div>

            <dl className="grid gap-2 text-xs text-text-muted sm:grid-cols-2">
              <div>
                <dt className="inline font-medium">Parcel ID: </dt>
                <dd className="inline font-mono tabular-nums">{detail.id}</dd>
              </div>
              <div>
                <dt className="inline font-medium">Booked: </dt>
                <dd className="inline font-mono tabular-nums">
                  {new Date(detail.created_at).toLocaleString('en-LK')}
                </dd>
              </div>
            </dl>

            {receiptError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-xs text-status-error-ink"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{receiptError}</span>
              </div>
            )}
          </div>
        ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-6 py-4">
          {detail && (
            <Button
              variant="outline"
              type="button"
              disabled={downloadingReceipt}
              data-testid="booking-receipt-btn"
              onClick={() => void handleDownloadReceipt()}
            >
              <ReceiptIcon className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
              {downloadingReceipt ? 'Loading receipt…' : 'View receipt'}
            </Button>
          )}
          <Button asChild>
            <Link to={`/portal/tracking/${encodeURIComponent(detail?.tracking_number || trackingNumber)}`}>
              Track shipment
              <ExternalLink className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="outline" type="button" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
      {receipt && (
        <Dialog open onOpenChange={open => { if (!open) setReceipt(undefined); }}>
          <DialogContent className="space-y-4 p-6" data-testid="booking-receipt">
            <DialogTitle>Booking receipt</DialogTitle>
            <DialogDescription className="font-mono tabular-nums">
              {receipt.tracking_number || detail?.tracking_number || trackingNumber}
            </DialogDescription>
            <dl className="grid gap-3 rounded-sm border border-border bg-surface-subtle p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-text-muted">Receipt number</dt>
                <dd className="mt-0.5 font-mono font-medium tabular-nums text-text">{receipt.receipt_number}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Total</dt>
                <dd className="mt-0.5 font-mono font-semibold tabular-nums text-text">
                  {receipt.financial_summary.total_fee_formatted}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-text-muted">Payment status</dt>
                <dd className="mt-0.5 font-mono text-xs text-text">{receipt.payment_status}</dd>
              </div>
              {receipt.service_level && (
                <div>
                  <dt className="text-xs text-text-muted">Service level</dt>
                  <dd className="mt-0.5 font-mono text-xs text-text">{receipt.service_level}</dd>
                </div>
              )}
              {receipt.package_summary?.origin_zone && receipt.package_summary?.destination_zone && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-text-muted">Route &amp; chargeable weight</dt>
                  <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                    {receipt.package_summary.origin_zone} → {receipt.package_summary.destination_zone}
                    {receipt.package_summary.chargeable_weight_kg !== undefined
                      ? ` · ${receipt.package_summary.chargeable_weight_kg} kg`
                      : ''}
                  </dd>
                </div>
              )}
              {receipt.barcode && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-text-muted">Barcode value</dt>
                  <dd className="mt-0.5 font-mono text-xs text-text">{receipt.barcode}</dd>
                </div>
              )}
            </dl>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <Printer className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                Print receipt
              </Button>
              <Button type="button" onClick={() => setReceipt(undefined)}>
                Done
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Dialog>
  );
}
