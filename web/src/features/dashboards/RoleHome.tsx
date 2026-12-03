import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  RefreshCw,
  Search,
  Store,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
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
  item_description?: string;
  created_at: string;
};

type StatusFilter = 'all' | 'active' | 'attention' | 'delivered' | 'other';
const PAGE_SIZE = 10;
const ATTENTION_STATUSES = new Set(['ATTEMPT_FAILED', 'NEEDS_ATTENTION', 'DELIVERY_FAILED']);
const TERMINAL_STATUSES = new Set(['DELIVERED', 'CANCELLED', 'DELIVERY_FAILED', 'FAILED', 'RETURNED']);

function matchesFilter(status: string, filter: StatusFilter): boolean {
  const s = status.toUpperCase();
  if (filter === 'all') return true;
  if (filter === 'delivered') return s === 'DELIVERED';
  if (filter === 'attention') return ATTENTION_STATUSES.has(s);
  if (filter === 'active') return !TERMINAL_STATUSES.has(s) && !ATTENTION_STATUSES.has(s);
  return s === 'RETURNED' || s === 'CANCELLED' || s === 'DELIVERY_FAILED' || s === 'FAILED';
}

function ShipmentOverview({ merchant, token }: { merchant: boolean; token: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selected, setSelected] = useState<{ id: string; trackingNumber: string }>();

  const queryText = searchParams.get('q') ?? '';
  const filterParam = (searchParams.get('filter') as StatusFilter) || 'all';
  const activeFilter: StatusFilter = ['all', 'active', 'attention', 'delivered', 'other'].includes(filterParam)
    ? filterParam
    : 'all';
  const pageParam = Math.max(1, Number(searchParams.get('page')) || 1);

  const updateParams = (patch: { q?: string; filter?: StatusFilter; page?: number }) => {
    const next = new URLSearchParams(searchParams);
    if (patch.q !== undefined) {
      if (patch.q) next.set('q', patch.q);
      else next.delete('q');
    }
    if (patch.filter !== undefined) {
      if (patch.filter && patch.filter !== 'all') next.set('filter', patch.filter);
      else next.delete('filter');
    }
    if (patch.page !== undefined) {
      if (patch.page > 1) next.set('page', String(patch.page));
      else next.delete('page');
    }
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    const paramKey = merchant ? 'order' : 'parcel';
    const paramId = searchParams.get(paramKey)?.trim();
    if (!paramId) return;
    setSelected(current => (current?.id === paramId ? current : { id: paramId, trackingNumber: '' }));
  }, [merchant, searchParams]);

  const title = merchant ? 'Orders' : 'Your parcels';

  const {
    data: queryData,
    isLoading,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: ['parcels', merchant ? 'merchant' : 'customer', token],
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const options = { token, signal };
      if (merchant) {
        const rows = await portalRequest<Shipment[]>('/merchant/orders', options);
        return { rows: Array.isArray(rows) ? rows : [], total: Array.isArray(rows) ? rows.length : 0, unavailable: false };
      }
      try {
        const data = await portalRequest<{ items: Shipment[]; total?: number } | Shipment[]>(
          '/parcels?page=1&page_size=100',
          { ...options, allowUnwrapped: true },
        );
        const rows = Array.isArray(data) ? data : data?.items ?? [];
        const total = Array.isArray(data) ? rows.length : (data?.total ?? rows.length);
        return { rows, total, unavailable: false };
      } catch (cause) {
        if (cause instanceof PortalError && [404, 405, 501].includes(cause.status)) {
          return { rows: [] as Shipment[], total: 0, unavailable: true };
        }
        throw cause;
      }
    },
  });

  const rows = useMemo(() => queryData?.rows ?? [], [queryData?.rows]);
  const unavailable = queryData?.unavailable ?? false;
  const loadError = queryError ? errorMessage(queryError) : '';

  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [rows],
  );

  const delivered = useMemo(() => rows.filter(r => r.status === 'DELIVERED').length, [rows]);
  const needsAttention = useMemo(() => rows.filter(r => ATTENTION_STATUSES.has(r.status)).length, [rows]);
  const activeCount = useMemo(
    () => rows.filter(r => matchesFilter(r.status, 'active')).length,
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return sortedRows.filter(row => {
      if (!matchesFilter(row.status, activeFilter)) return false;
      if (!q) return true;
      const city = row.dropoff_city || row.dropoff?.city || '';
      const haystack = [row.tracking_number, row.recipient_name, city, row.item_description, row.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [sortedRows, activeFilter, queryText]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(pageParam, totalPages);
  const pageRows = useMemo(
    () => filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredRows, currentPage],
  );

  const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: rows.length },
    { id: 'active', label: 'In progress', count: rows.filter(r => matchesFilter(r.status, 'active')).length },
    { id: 'attention', label: 'Needs attention', count: needsAttention },
    { id: 'delivered', label: 'Delivered', count: delivered },
    { id: 'other', label: 'Returned / Cancelled', count: rows.filter(r => matchesFilter(r.status, 'other')).length },
  ];

  return (
    <>
      {isLoading && (
        <section aria-label="Loading shipment summary" className="grid gap-4 sm:grid-cols-12">
          <Skeleton className="h-28 rounded-lg sm:col-span-6" />
          <Skeleton className="h-28 rounded-lg sm:col-span-3" />
          <Skeleton className="h-28 rounded-lg sm:col-span-3" />
        </section>
      )}

      {!isLoading && !loadError && !unavailable && (
        <section aria-label="Shipment summary" className="grid gap-5 sm:grid-cols-12 tp-fade-up">
          <Card
            onClick={() => updateParams({ filter: 'all', page: 1 })}
            className={`sm:col-span-6 cursor-pointer rounded-lg bg-surface tp-card-interactive ${
              activeFilter === 'all' ? 'border-primary' : 'border-border'
            }`}
          >
            <CardContent className="flex items-center justify-between p-6">
              <div>
                <p className="text-sm font-medium text-text-muted">
                  {merchant ? 'Orders in list' : 'Active & recent parcels'}
                </p>
                <p className="mt-1.5 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                  {queryData?.total ?? rows.length}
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

          <Card
            onClick={() => updateParams({ filter: activeFilter === 'delivered' ? 'all' : 'delivered', page: 1 })}
            className={`sm:col-span-3 cursor-pointer rounded-lg bg-surface tp-card-interactive ${
              activeFilter === 'delivered' ? 'border-status-success-border' : 'border-border'
            }`}
          >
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

          <Card
            onClick={() => updateParams({ filter: activeFilter === 'attention' ? 'all' : 'attention', page: 1 })}
            className={`sm:col-span-3 cursor-pointer rounded-lg bg-surface tp-card-interactive ${
              activeFilter === 'attention' ? 'border-status-warning-border' : 'border-border'
            }`}
          >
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
        <CardHeader className="space-y-4 border-b border-border-subtle px-6 py-4">
          <div className="flex flex-row flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold tracking-tight text-text">{title}</h2>
            <Button asChild variant="outline" size="sm" className="group h-9 gap-1.5 rounded-full px-4 tp-press">
              <Link to={merchant ? '/portal/merchants/orders' : '/portal/tracking'}>
                <span>{merchant ? 'All orders' : 'Track a parcel'}</span>
                <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          {!isLoading && !loadError && !unavailable && rows.length > 0 && (
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-sm">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" aria-hidden="true" />
                <Input
                  value={queryText}
                  onChange={e => updateParams({ q: e.target.value, page: 1 })}
                  placeholder="Search tracking #, recipient, city…"
                  aria-label="Search your parcels"
                  data-testid="dashboard-parcel-search-input"
                  className="h-10 rounded-full pl-9 pr-9 text-sm"
                />
                {queryText && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Clear search"
                    onClick={() => updateParams({ q: '', page: 1 })}
                    className="absolute right-1.5 top-1/2 size-7 -translate-y-1/2 rounded-full text-text-muted hover:text-text"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter parcels by status">
                {filterTabs.map(tab => (
                  <Button
                    key={tab.id}
                    type="button"
                    size="sm"
                    variant={activeFilter === tab.id ? 'default' : 'outline'}
                    onClick={() => updateParams({ filter: tab.id, page: 1 })}
                    className="h-8 gap-1.5 rounded-full px-3 text-xs tp-press"
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-xs tabular-nums opacity-80">{tab.count}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {isLoading && (
            <div role="status" aria-label={`Loading ${merchant ? 'orders' : 'parcels'}`} className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}

          {loadError && (
            <div className="space-y-3 p-5">
              <p
                role="alert"
                className="rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm text-status-error-ink"
              >
                Couldn’t load {merchant ? 'orders' : 'parcels'}. {loadError}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 rounded-full px-4 tp-press"
                onClick={() => void refetch()}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          {unavailable && (
            <p className="p-5 text-sm text-text-muted">Recent parcels are currently unavailable.</p>
          )}

          {!isLoading && !loadError && !unavailable && rows.length === 0 && (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <EmptyStateVector variant="no-parcels" />
              <p className="mt-3 font-display text-lg font-semibold text-text">
                {merchant ? 'No orders yet' : 'Ready for your first pickup'}
              </p>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {merchant
                  ? 'Import orders via CSV/JSON or connect your store through the Orders page.'
                  : 'Lock an upfront tariff quote for 15 minutes, schedule a doorstep courier, and track every milestone live.'}
              </p>
              {!merchant && (
                <div className="mt-6 grid w-full max-w-2xl gap-3 text-left sm:grid-cols-3">
                  <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                    <span className="font-mono text-xs font-medium text-primary">01</span>
                    <p className="mt-1 text-sm font-medium text-text">Instant quote</p>
                    <p className="mt-0.5 text-xs text-text-muted">Enter pickup &amp; delivery postal codes.</p>
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                    <span className="font-mono text-xs font-medium text-primary">02</span>
                    <p className="mt-1 text-sm font-medium text-text">Doorstep pickup</p>
                    <p className="mt-0.5 text-xs text-text-muted">See your courier’s name &amp; phone live.</p>
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                    <span className="font-mono text-xs font-medium text-primary">03</span>
                    <p className="mt-1 text-sm font-medium text-text">Proof &amp; receipt</p>
                    <p className="mt-0.5 text-xs text-text-muted">Verified signature/photo &amp; PDF receipt.</p>
                  </div>
                </div>
              )}
              <Button asChild className="mt-6 h-10 gap-1.5 rounded-full px-6 tp-press">
                <Link to={merchant ? '/portal/merchants/orders' : '/portal/book'}>
                  <Plus className="size-4" aria-hidden="true" />
                  {merchant ? 'Go to orders' : 'Book your first parcel'}
                </Link>
              </Button>
            </div>
          )}

          {!isLoading && !loadError && !unavailable && rows.length > 0 && filteredRows.length === 0 && (
            <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
              <EmptyStateVector variant="no-route-match" />
              <p className="mt-3 text-base font-medium text-text">No matching parcels</p>
              <p className="mt-1 text-sm text-text-muted">
                Try clearing your search or switching status filters.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4 h-9 rounded-full px-4 tp-press"
                onClick={() => updateParams({ q: '', filter: 'all', page: 1 })}
              >
                Clear filters
              </Button>
            </div>
          )}

          {pageRows.length > 0 && (
            <>
              {/* Mobile Stacked Cards (< md): zero horizontal clipping */}
              <div className="divide-y divide-border-subtle md:hidden">
                {pageRows.map(row => {
                  const rowId = row.parcel_id || row.id;
                  const city = row.dropoff_city || row.dropoff?.city;
                  const recipientLine = [row.recipient_name, city].filter(Boolean).join(' · ') || '—';
                  return (
                    <div key={row.tracking_number} className="space-y-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={`/portal/tracking/${encodeURIComponent(row.tracking_number)}`}
                          state={rowId ? { parcelId: rowId } : undefined}
                          className="font-mono text-sm font-semibold tabular-nums text-primary hover:underline"
                        >
                          {row.tracking_number}
                        </Link>
                        <PortalStatus status={row.status} />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
                        <span className="truncate">{recipientLine}</span>
                        <time className="shrink-0 font-mono tabular-nums" dateTime={row.created_at}>
                          {new Date(row.created_at).toLocaleDateString('en-LK')}
                        </time>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <Button asChild variant="outline" size="sm" className="h-10 flex-1 rounded-full tp-press">
                          <Link
                            to={`/portal/tracking/${encodeURIComponent(row.tracking_number)}`}
                            state={rowId ? { parcelId: rowId } : undefined}
                          >
                            Track journey
                          </Link>
                        </Button>
                        {rowId && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-10 flex-1 rounded-full tp-press"
                            aria-label={`View details for ${row.tracking_number}`}
                            data-testid={`dashboard-order-details-mobile-${rowId}`}
                            onClick={() => setSelected({ id: rowId, trackingNumber: row.tracking_number })}
                          >
                            Details
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden overflow-x-auto md:block">
                <Table aria-label={title}>
                  <TableHeader>
                    <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
                      <TableHead>Tracking number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Booked</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageRows.map(row => {
                      const rowId = row.parcel_id || row.id;
                      const city = row.dropoff_city || row.dropoff?.city;
                      const recipientLine = [row.recipient_name, city].filter(Boolean).join(' · ') || '—';
                      return (
                        <TableRow key={row.tracking_number} className="hover:bg-surface-subtle/60">
                          <TableCell>
                            <Button asChild variant="link" className="h-auto justify-start p-0 font-mono text-sm tabular-nums">
                              <Link
                                to={`/portal/tracking/${encodeURIComponent(row.tracking_number)}`}
                                state={rowId ? { parcelId: rowId } : undefined}
                              >
                                {row.tracking_number}
                              </Link>
                            </Button>
                          </TableCell>
                          <TableCell>
                            <PortalStatus status={row.status} />
                          </TableCell>
                          <TableCell className="text-sm text-text-muted">
                            {recipientLine}
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums text-text-muted">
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

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-6 py-3.5 text-xs text-text-muted">
                  <span className="font-mono tabular-nums">
                    Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredRows.length)} of {filteredRows.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentPage <= 1}
                      onClick={() => updateParams({ page: currentPage - 1 })}
                      className="h-9 gap-1 rounded-full px-3.5 tp-press"
                    >
                      <ChevronLeft className="size-3.5" aria-hidden="true" />
                      Previous
                    </Button>
                    <span className="font-mono tabular-nums text-text">
                      Page {currentPage} / {totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentPage >= totalPages}
                      onClick={() => updateParams({ page: currentPage + 1 })}
                      className="h-9 gap-1 rounded-full px-3.5 tp-press"
                    >
                      Next
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </>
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
