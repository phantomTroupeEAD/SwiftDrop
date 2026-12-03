import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Package, Plus, RefreshCw, Store } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { errorMessage, PortalError, portalRequest } from '@/features/customer-merchant/portal/api';
import { PortalFooter, PortalHeader, PortalStatus } from '@/features/customer-merchant/portal/PortalLayout';
import { MerchantProfileBanner } from '@/features/customer-merchant/portal/MerchantProfileBanner';
import { AssistantChat } from '@/features/customer-merchant/portal/AssistantChat';
import { OrderDetailDialog } from '@/features/customer-merchant/portal/OrderDetailDialog';
import { CustomerParcelDetailDialog } from '@/features/customer-merchant/portal/CustomerParcelDetailDialog';

type Shipment = {
  id?: string;
  parcel_id?: string;
  tracking_number: string;
  status: string;
  recipient_name?: string;
  dropoff_city?: string;
  dropoff?: { city?: string };
  created_at: string;
};

type ShipmentResult = { rows: Shipment[]; error?: string; unavailable?: boolean };

function ShipmentOverview({ merchant, token }: { merchant: boolean; token: string }) {
  const [result, setResult] = useState<ShipmentResult>();
  const [attempt, setAttempt] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const [selected, setSelected] = useState<{ id: string; trackingNumber: string }>();

  useEffect(() => {
    const paramKey = merchant ? 'order' : 'parcel';
    const paramId = searchParams.get(paramKey)?.trim();
    if (!paramId) return;
    setSelected(current => (current?.id === paramId ? current : { id: paramId, trackingNumber: '' }));
  }, [merchant, searchParams]);

  const title = merchant ? 'Recent orders' : 'Recent parcels';

  useEffect(() => {
    const controller = new AbortController();
    const options = { token, signal: controller.signal };
    const request = merchant
      ? portalRequest<Shipment[]>('/merchant/orders', options)
      : portalRequest<{ items: Shipment[] } | Shipment[]>('/parcels?page=1&page_size=20', { ...options, allowUnwrapped: true }).then(
          data => (Array.isArray(data) ? data : data?.items ?? [])
        );
    void request.then(rows => {
      if (!Array.isArray(rows)) throw new Error('Unexpected shipment list');
      if (!controller.signal.aborted) setResult({ rows });
    }).catch(cause => {
      if (controller.signal.aborted) return;
      if (!merchant && cause instanceof PortalError && [404, 405, 501].includes(cause.status)) {
        setResult({ rows: [], unavailable: true });
        return;
      }
      setResult({ rows: [], error: errorMessage(cause) });
    });
    return () => controller.abort();
  }, [merchant, token, attempt]);

  const rows = result?.rows ?? [];
  const recent = [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 6);
  const delivered = rows.filter(row => row.status === 'DELIVERED').length;
  const needsAttention = rows.filter(row => ['ATTEMPT_FAILED', 'NEEDS_ATTENTION', 'DELIVERY_FAILED'].includes(row.status)).length;
  const activeCount = rows.filter(row => !['DELIVERED', 'CANCELLED', 'DELIVERY_FAILED', 'FAILED'].includes(row.status)).length;

  return (
    <>
      {!result && (
        <section aria-label="Loading shipment summary" className="grid gap-4 sm:grid-cols-12">
          <Skeleton className="h-28 rounded-md sm:col-span-6" />
          <Skeleton className="h-28 rounded-md sm:col-span-3" />
          <Skeleton className="h-28 rounded-md sm:col-span-3" />
        </section>
      )}

      {result && !result.error && !result.unavailable && (
        <section aria-label="Shipment summary" className="grid gap-5 sm:grid-cols-12 tp-fade-up">
          <Card className="sm:col-span-6 rounded-lg border-border bg-surface tp-card-interactive">
            <CardContent className="flex items-center justify-between p-6">
              <div>
                <p className="text-sm font-medium text-text-muted">
                  {merchant ? 'Orders in list' : 'Active & recent parcels'}
                </p>
                <p className="mt-1.5 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                  {rows.length}
                </p>
                <p className="mt-1 text-xs text-text-subtle tabular-nums">
                  {activeCount} currently in progress
                </p>
              </div>
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-tint text-primary">
                <Package className="size-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>

          <Card className="sm:col-span-3 rounded-lg border-border bg-surface tp-card-interactive">
            <CardContent className="flex items-center justify-between gap-3 p-6">
              <div>
                <p className="text-sm font-medium text-text-muted">Delivered</p>
                <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                  {delivered}
                </p>
              </div>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-status-success-bg text-status-success-ink">
                <CheckCircle2 className="size-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>

          <Card className="sm:col-span-3 rounded-lg border-border bg-surface tp-card-interactive">
            <CardContent className="flex items-center justify-between gap-3 p-6">
              <div>
                <p className="text-sm font-medium text-text-muted">Needs attention</p>
                <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                  {needsAttention}
                </p>
              </div>
              <span
                className={
                  needsAttention > 0
                    ? 'grid size-10 shrink-0 place-items-center rounded-full bg-status-warning-bg text-status-warning-ink'
                    : 'grid size-10 shrink-0 place-items-center rounded-full bg-surface-subtle text-text-subtle'
                }
              >
                <AlertTriangle className="size-5" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        </section>
      )}

      <Card className="rounded-lg border-border bg-surface tp-fade-up">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-6 py-4">
          <h2 className="font-display text-lg font-semibold tracking-tight text-text">{title}</h2>
          <Button asChild variant="outline" size="sm" className="group h-9 gap-1.5 rounded-full px-4 tp-press">
            <Link to={merchant ? '/portal/merchants/orders' : '/portal/tracking'}>
              <span>{merchant ? 'All orders' : 'Track a parcel'}</span>
              <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {!result && (
            <div role="status" aria-label={`Loading ${merchant ? 'orders' : 'parcels'}`} className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}

          {result?.error && (
            <div className="space-y-3 p-5">
              <p
                role="alert"
                className="rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm text-status-error-ink"
              >
                Couldn’t load {merchant ? 'orders' : 'parcels'}. {result.error}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 tp-press"
                onClick={() => {
                  setResult(undefined);
                  setAttempt(value => value + 1);
                }}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          {result?.unavailable && (
            <p className="p-5 text-sm text-text-muted">Recent parcels are currently unavailable.</p>
          )}

          {result && !result.error && !result.unavailable && recent.length === 0 && (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <EmptyStateVector variant="no-parcels" />
              <p className="mt-3 text-base font-medium text-text">
                {merchant ? 'No orders yet.' : 'No parcels yet.'}
              </p>
              <p className="mt-1 max-w-sm text-sm text-text-muted">
                {merchant
                  ? 'Import orders via CSV/JSON or connect your store through the Orders page.'
                  : 'Book your first pickup to get an instant tariff quote and live tracking.'}
              </p>
              <Button asChild className="mt-5 h-10 gap-1.5 rounded-full px-5 tp-press">
                <Link to={merchant ? '/portal/merchants/orders' : '/portal/book'}>
                  <Plus className="size-4" aria-hidden="true" />
                  {merchant ? 'Go to orders' : 'Book a parcel'}
                </Link>
              </Button>
            </div>
          )}

          {recent.length > 0 && (
            <div className="overflow-x-auto">
              <Table aria-label={title}>
                <TableHeader>
                  <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
                    <TableHead>Tracking number</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Recipient</TableHead>
                    <TableHead className="hidden md:table-cell">Booked</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.map(row => {
                    const rowId = row.parcel_id || row.id;
                    const city = row.dropoff_city || row.dropoff?.city;
                    const recipientLine = [row.recipient_name, city].filter(Boolean).join(' · ') || '—';
                    return (
                      <TableRow key={row.tracking_number} className="hover:bg-surface-subtle/60">
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <Button asChild variant="link" className="h-auto justify-start p-0 font-mono text-sm tabular-nums">
                              <Link
                                to={`/portal/tracking/${encodeURIComponent(row.tracking_number)}`}
                                state={rowId ? { parcelId: rowId } : undefined}
                              >
                                {row.tracking_number}
                              </Link>
                            </Button>
                            <span className="text-xs text-text-muted sm:hidden">{recipientLine}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <PortalStatus status={row.status} />
                        </TableCell>
                        <TableCell className="hidden text-sm text-text-muted sm:table-cell">
                          {recipientLine}
                        </TableCell>
                        <TableCell className="hidden font-mono text-xs tabular-nums text-text-muted md:table-cell">
                          <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString('en-LK')}</time>
                        </TableCell>
                        <TableCell className="text-right">
                          {rowId && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 rounded-full px-3.5 tp-press"
                              aria-label={`View details for ${row.tracking_number}`}
                              data-testid={`dashboard-order-details-btn-${rowId}`}
                              onClick={() => setSelected({ id: rowId, trackingNumber: row.tracking_number })}
                            >
                              Details
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selected && (
        merchant ? (
          <OrderDetailDialog
            parcelId={selected.id}
            trackingNumber={selected.trackingNumber}
            token={token}
            onClose={() => {
              setSelected(undefined);
              if (searchParams.has('order')) {
                const next = new URLSearchParams(searchParams);
                next.delete('order');
                setSearchParams(next, { replace: true });
              }
            }}
          />
        ) : (
          <CustomerParcelDetailDialog
            parcelId={selected.id}
            trackingNumber={selected.trackingNumber}
            token={token}
            onClose={() => {
              setSelected(undefined);
              if (searchParams.has('parcel')) {
                const next = new URLSearchParams(searchParams);
                next.delete('parcel');
                setSearchParams(next, { replace: true });
              }
            }}
          />
        )
      )}
    </>
  );
}

export function RoleHome() {
  const { user, accessToken } = useAuth();
  if (!user || (user.role !== 'CUSTOMER' && user.role !== 'MERCHANT')) return null;
  const merchant = user.role === 'MERCHANT';

  return (
    <div data-role={user.role} className="flex min-h-screen flex-col bg-canvas text-text transition-colors duration-150">
      <PortalHeader profile={user.role === 'MERCHANT' ? 'merchant' : 'customer'} />
      <main className="mx-auto w-full max-w-screen-2xl flex-1 px-4 pb-16 pt-10 sm:px-8 lg:px-12" id="main-content">
        <section
          className="portal-hero relative mb-8 overflow-hidden rounded-lg border border-chrome-line bg-chrome p-7 text-chrome-foreground sm:p-10 tp-fade-up"
          aria-labelledby="portal-title"
        >
          <img
            src={merchant ? '/merchant-fulfillment-hero.jpg' : '/customer-parcel-hero.jpg'}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="tp-chrome-scrim absolute inset-0" aria-hidden="true" />
          <div className="relative z-10 flex flex-col items-start gap-5">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-chrome-accent">
                {merchant ? <Store className="size-4" aria-hidden="true" /> : <Package className="size-4" aria-hidden="true" />}
                <span>{merchant ? 'Merchant console' : 'Customer portal'}</span>
              </div>
              <h1
                id="portal-title"
                className="font-display text-3xl font-semibold tracking-tight text-chrome-foreground sm:text-4xl"
              >
                {merchant ? 'Ship and manage orders' : 'Deliveries, tracked to the door'}
              </h1>
              <p className="max-w-lg text-sm text-chrome-muted sm:text-base">
                {merchant
                  ? 'Review recent orders and manage shipping for your business.'
                  : 'Book pickups with upfront rates and follow every mile live.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="sm" className="group h-10 gap-2 rounded-full px-5 tp-press">
                <Link to={merchant ? '/portal/merchants/orders' : '/portal/book'}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{merchant ? 'Manage orders' : 'Book a parcel'}</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="group h-10 gap-2 rounded-full px-5 tp-press"
              >
                <Link to={merchant ? '/portal/merchants/docs' : '/portal/tracking'}>
                  <span>{merchant ? 'API docs' : 'Track parcel'}</span>
                  <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-3">
          <div className={merchant ? 'min-w-0 space-y-6 lg:col-span-2' : 'min-w-0 space-y-6 lg:col-span-3'}>
            {(user.role === 'CUSTOMER' || user.role === 'MERCHANT') && accessToken && (
              <ShipmentOverview
                key={`${user.id}:${user.role}:${user.tenant_id ?? ''}`}
                merchant={user.role === 'MERCHANT'}
                token={accessToken}
              />
            )}
          </div>
          {merchant && (
            <aside className="min-w-0 space-y-6">
              {user.role === 'MERCHANT' && accessToken && (
                <MerchantProfileBanner key={accessToken} token={accessToken} />
              )}
            </aside>
          )}
        </div>
      </main>
      <PortalFooter profile={user.role === 'MERCHANT' ? 'merchant' : 'customer'} />
      {accessToken && <AssistantChat key={`${user.id}:${user.role}`} token={accessToken} role={user.role} />}
    </div>
  );
}
