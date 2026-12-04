import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ExternalLink, Receipt as ReceiptIcon, RefreshCw } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { errorMessage, portalRequest, statusLabel } from './api';
import { OfficialReceiptDialog, type ReceiptData } from './OfficialReceiptDialog';
import {
  CourierDeliverySection,
  type CustomerParcelDetail,
  fetchParcelReceipt,
  ParcelAddressCard,
  ParcelFeeSection,
  toReceiptContext,
} from './ParcelDetailSections';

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
  const [receipt, setReceipt] = useState<ReceiptData>();
  const [error, setError] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [loadingReceipt, setLoadingReceipt] = useState(false);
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

  async function handleOpenReceipt() {
    if (loadingReceipt) return;
    setLoadingReceipt(true);
    setReceiptError('');
    try {
      const next = await fetchParcelReceipt(parcelId, token);
      setReceipt(next);
    } catch (cause) {
      setReceiptError(errorMessage(cause));
    } finally {
      setLoadingReceipt(false);
    }
  }

  const statusKey = detail?.status?.toUpperCase() ?? '';

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent
        className="flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden p-0"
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
            <Badge variant={statusBadgeVariant[statusKey] ?? 'neutral'} showDot>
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

            <ParcelFeeSection detail={detail} />

            <Separator />

            <CourierDeliverySection detail={detail} token={token} />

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
              className="rounded-full tp-press"
              disabled={loadingReceipt}
              onClick={() => void handleOpenReceipt()}
            >
              <ReceiptIcon className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
              {loadingReceipt ? 'Loading…' : 'Receipt & Quotation'}
            </Button>
          )}
          <Button asChild className="rounded-full tp-press">
            <Link to={`/portal/tracking/${encodeURIComponent(detail?.tracking_number || trackingNumber)}`}>
              Track shipment
              <ExternalLink className="ml-2 h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="outline" type="button" className="rounded-full tp-press" onClick={onClose}>
            Close
          </Button>
        </div>
      </DialogContent>
      {receipt && (
        <OfficialReceiptDialog
          open
          onOpenChange={open => { if (!open) setReceipt(undefined); }}
          receipt={receipt}
          context={detail ? toReceiptContext(detail) : undefined}
        />
      )}
    </Dialog>
  );
}
