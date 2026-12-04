import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  Key,
  Plus,
  RefreshCw,
  Search,
  Store,
  Webhook,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { errorMessage } from '@/features/customer-merchant/portal/api';
import { PortalFooter, PortalHeader, PortalStatus } from '@/features/customer-merchant/portal/PortalLayout';
import { AssistantChat } from '@/features/customer-merchant/portal/AssistantChat';
import { OrderDetailDialog } from '@/features/customer-merchant/portal/OrderDetailDialog';
import {
  copyOrderTrackingUrl,
  useMerchantOrders,
  useMerchantProfile,
} from './merchantApi';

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

export function MerchantHome() {
  const { user, accessToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selected, setSelected] = useState<{ id: string; trackingNumber: string }>();
  const [copiedId, setCopiedId] = useState(false);
  const [copiedTracking, setCopiedTracking] = useState<string | null>(null);

  const profileQuery = useMerchantProfile(accessToken);
  const ordersQuery = useMerchantOrders(accessToken);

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

  const rows = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data]);
  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
    [rows],
  );

  const delivered = useMemo(() => rows.filter((r) => r.status === 'DELIVERED').length, [rows]);
  const needsAttention = useMemo(() => rows.filter((r) => ATTENTION_STATUSES.has(r.status)).length, [rows]);
  const activeCount = useMemo(() => rows.filter((r) => matchesFilter(r.status, 'active')).length, [rows]);
  const deliveryRate = rows.length > 0 ? Math.round((delivered / rows.length) * 100) : null;

  const filteredRows = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return sortedRows.filter((row) => {
      if (!matchesFilter(row.status, activeFilter)) return false;
      if (!q) return true;
      const haystack = [
        row.tracking_number,
        row.merchant_reference,
        row.recipient_name,
        row.dropoff_city,
        row.status,
      ]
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
    { id: 'active', label: 'In progress', count: activeCount },
    { id: 'attention', label: 'Needs attention', count: needsAttention },
    { id: 'delivered', label: 'Delivered', count: delivered },
    { id: 'other', label: 'Returned / Cancelled', count: rows.filter((r) => matchesFilter(r.status, 'other')).length },
  ];

  if (!user) return null;

  return (
    <div data-role="MERCHANT" className="flex min-h-screen flex-col bg-canvas text-text transition-colors duration-150">
      <PortalHeader profile="merchant" />

      <main className="mx-auto w-full max-w-screen-2xl flex-1 px-4 pb-16 pt-10 sm:px-8 lg:px-12" id="main-content">
        {/* Compact Merchant Hero */}
        <section
          className="portal-hero relative mb-8 overflow-hidden rounded-xl border border-chrome-line bg-chrome p-7 text-chrome-foreground sm:p-10 tp-fade-up"
          aria-labelledby="portal-title"
        >
          <img
            src="/merchant-fulfillment-hero.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="tp-chrome-scrim absolute inset-0" aria-hidden="true" />
          <div className="relative z-10 flex flex-col items-start gap-5">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-chrome-accent">
                <Store className="size-4" strokeWidth={1.5} aria-hidden="true" />
                <span>{profileQuery.data?.business_name || 'Merchant portal'}</span>
              </div>
              <h1
                id="portal-title"
                className="font-display text-3xl font-semibold tracking-tight text-chrome-foreground sm:text-4xl"
              >
                Ship and track your orders
              </h1>
              <p className="max-w-lg text-sm text-chrome-muted sm:text-base">
                Create single orders, upload a spreadsheet, or print QR shipping labels in seconds
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="sm" className="h-10 gap-2 rounded-full px-5 tp-press">
                <Link to="/portal/merchants/new">
                  <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>Create order</span>
                </Link>
              </Button>
              <Button
                asChild
                variant="secondary"
                size="sm"
                className="group h-10 gap-2 rounded-full px-5 tp-press"
              >
                <Link to="/portal/merchants/import">
                  <FileSpreadsheet className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>Upload CSV</span>
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            {/* 4-Metric Operational Strip */}
            {ordersQuery.isLoading ? (
              <section aria-label="Loading order summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-28 rounded-xl" />
              </section>
            ) : !ordersQuery.isError && (
              <section aria-label="Order summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 tp-fade-up">
                <Card
                  onClick={() => updateParams({ filter: activeFilter === 'active' ? 'all' : 'active', page: 1 })}
                  className={`cursor-pointer rounded-xl bg-surface tp-card-interactive ${
                    activeFilter === 'active' ? 'border-primary' : 'border-border'
                  }`}
                >
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-text-muted">In progress</p>
                    <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                      {activeCount}
                    </p>
                  </CardContent>
                </Card>

                <Card
                  onClick={() => updateParams({ filter: activeFilter === 'delivered' ? 'all' : 'delivered', page: 1 })}
                  className={`cursor-pointer rounded-xl bg-surface tp-card-interactive ${
                    activeFilter === 'delivered' ? 'border-status-success-border' : 'border-border'
                  }`}
                >
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-text-muted">Delivered</p>
                      {deliveryRate !== null && (
                        <span className="font-mono text-xs font-medium tabular-nums text-status-success-ink">
                          {deliveryRate}%
                        </span>
                      )}
                    </div>
                    <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                      {delivered}
                    </p>
                  </CardContent>
                </Card>

                <Card
                  onClick={() => updateParams({ filter: activeFilter === 'attention' ? 'all' : 'attention', page: 1 })}
                  className={`cursor-pointer rounded-xl bg-surface tp-card-interactive ${
                    activeFilter === 'attention'
                      ? 'border-status-warning-border'
                      : needsAttention > 0
                        ? 'border-status-warning-border bg-status-warning-bg/30'
                        : 'border-border'
                  }`}
                >
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-text-muted">Needs attention</p>
                      {needsAttention > 0 && (
                        <AlertTriangle className="size-4 text-status-warning-ink" strokeWidth={1.5} aria-hidden="true" />
                      )}
                    </div>
                    <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                      {needsAttention}
                    </p>
                  </CardContent>
                </Card>

                <Card
                  onClick={() => updateParams({ filter: 'all', page: 1 })}
                  className={`cursor-pointer rounded-xl bg-surface tp-card-interactive ${
                    activeFilter === 'all' ? 'border-primary' : 'border-border'
                  }`}
                >
                  <CardContent className="p-5">
                    <p className="text-xs font-medium text-text-muted">Total orders</p>
                    <p className="mt-2 font-mono text-3xl font-semibold tracking-tight tabular-nums text-text">
                      {rows.length}
                    </p>
                  </CardContent>
                </Card>
              </section>
            )}

            {/* Recent Orders Card */}
            <Card className="rounded-xl border-border bg-surface tp-fade-up">
              <CardHeader className="space-y-4 border-b border-border-subtle px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold tracking-tight text-text">
                    Recent orders
                  </h2>
                  <Button asChild variant="outline" size="sm" className="group h-9 gap-1.5 rounded-full px-4 tp-press">
                    <Link to="/portal/merchants/orders">
                      <span>All orders</span>
                      <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                  </Button>
                </div>

                {!ordersQuery.isLoading && !ordersQuery.isError && rows.length > 0 && (
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="relative w-full lg:max-w-sm">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.5} aria-hidden="true" />
                      <Input
                        value={queryText}
                        onChange={(e) => updateParams({ q: e.target.value, page: 1 })}
                        placeholder="Search tracking #, order ref, customer"
                        aria-label="Search your orders"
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
                          <X className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter orders by status">
                      {filterTabs.map((tab) => (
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
                {ordersQuery.isLoading && (
                  <div role="status" aria-label="Loading orders" className="space-y-3 p-5">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                )}

                {ordersQuery.isError && (
                  <div className="space-y-3 p-5">
                    <p role="alert" className="rounded-lg border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm text-status-error-ink">
                      Couldn&apos;t load orders: {errorMessage(ordersQuery.error)}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5 rounded-full px-4 tp-press"
                      onClick={() => void ordersQuery.refetch()}
                    >
                      <RefreshCw className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                      Retry
                    </Button>
                  </div>
                )}

                {!ordersQuery.isLoading && !ordersQuery.isError && rows.length === 0 && (
                  <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                    <EmptyStateVector variant="no-parcels" />
                    <p className="mt-3 font-display text-lg font-semibold text-text">
                      Ready for your first shipment
                    </p>
                    <p className="mt-1 max-w-md text-sm text-text-muted">
                      Choose how you want to start sending parcels with SwiftDrop
                    </p>
                    <div className="mt-6 grid w-full max-w-2xl gap-3 text-left sm:grid-cols-3">
                      <Link
                        to="/portal/merchants/new"
                        className="rounded-xl border border-border bg-surface-subtle p-4 transition-colors hover:border-primary"
                      >
                        <span className="font-mono text-xs font-medium text-primary">01</span>
                        <p className="mt-1 text-sm font-semibold text-text">Send one parcel</p>
                        <p className="mt-0.5 text-xs text-text-muted">
                          Enter buyer details and print a QR label
                        </p>
                      </Link>
                      <Link
                        to="/portal/merchants/import"
                        className="rounded-xl border border-border bg-surface-subtle p-4 transition-colors hover:border-primary"
                      >
                        <span className="font-mono text-xs font-medium text-primary">02</span>
                        <p className="mt-1 text-sm font-semibold text-text">Upload a CSV</p>
                        <p className="mt-0.5 text-xs text-text-muted">
                          Import up to 100 orders from Excel or Shopify
                        </p>
                      </Link>
                      <Link
                        to="/portal/merchants/api-keys"
                        className="rounded-xl border border-border bg-surface-subtle p-4 transition-colors hover:border-primary"
                      >
                        <span className="font-mono text-xs font-medium text-primary">03</span>
                        <p className="mt-1 text-sm font-semibold text-text">Connect your store</p>
                        <p className="mt-0.5 text-xs text-text-muted">
                          Optional API keys and live webhooks
                        </p>
                      </Link>
                    </div>
                  </div>
                )}

                {!ordersQuery.isLoading && !ordersQuery.isError && rows.length > 0 && filteredRows.length === 0 && (
                  <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
                    <EmptyStateVector variant="no-route-match" />
                    <p className="mt-3 text-base font-medium text-text">No matching orders</p>
                    <p className="mt-1 text-sm text-text-muted">
                      Clear your search or switch status filters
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
                    {/* Mobile cards */}
                    <div className="divide-y divide-border-subtle md:hidden">
                      {pageRows.map((row) => (
                        <div key={row.parcel_id} className="space-y-3 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Link
                              to={`/portal/tracking/${encodeURIComponent(row.tracking_number)}`}
                              className="font-mono text-sm font-semibold tabular-nums text-primary hover:underline"
                            >
                              {row.tracking_number}
                            </Link>
                            <PortalStatus status={row.status} />
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
                            <span className="truncate">
                              {[row.recipient_name, row.dropoff_city].filter(Boolean).join(', ') || '—'}
                            </span>
                            {row.merchant_reference && (
                              <span className="shrink-0 font-mono tabular-nums">{row.merchant_reference}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-10 flex-1 gap-1.5 rounded-full tp-press"
                              onClick={() => {
                                void copyOrderTrackingUrl(row.tracking_number).then(() => {
                                  setCopiedTracking(row.tracking_number);
                                  setTimeout(() => setCopiedTracking(null), 1500);
                                });
                              }}
                            >
                              {copiedTracking === row.tracking_number ? (
                                <Check className="size-3.5 text-status-success-ink" strokeWidth={1.5} />
                              ) : (
                                <Copy className="size-3.5" strokeWidth={1.5} />
                              )}
                              {copiedTracking === row.tracking_number ? 'Copied' : 'Copy link'}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="h-10 flex-1 rounded-full tp-press"
                              data-testid={`dashboard-order-details-mobile-${row.parcel_id}`}
                              onClick={() => setSelected({ id: row.parcel_id, trackingNumber: row.tracking_number })}
                            >
                              Details
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                      <Table aria-label="Recent merchant orders">
                        <TableHeader>
                          <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
                            <TableHead>Tracking number</TableHead>
                            <TableHead>Order ref</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Recipient</TableHead>
                            <TableHead>Booked</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pageRows.map((row) => (
                            <TableRow key={row.parcel_id} className="hover:bg-surface-subtle/60">
                              <TableCell>
                                <Link
                                  to={`/portal/tracking/${encodeURIComponent(row.tracking_number)}`}
                                  className="font-mono text-sm font-medium tabular-nums text-primary hover:underline"
                                >
                                  {row.tracking_number}
                                </Link>
                              </TableCell>
                              <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                                {row.merchant_reference || '—'}
                              </TableCell>
                              <TableCell>
                                <PortalStatus status={row.status} />
                              </TableCell>
                              <TableCell className="text-sm text-text-muted">
                                {[row.recipient_name, row.dropoff_city].filter(Boolean).join(', ') || '—'}
                              </TableCell>
                              <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                                <time dateTime={row.created_at}>
                                  {new Date(row.created_at).toLocaleDateString('en-LK')}
                                </time>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 rounded-full text-text-muted hover:text-text"
                                    aria-label={`Copy tracking link for ${row.tracking_number}`}
                                    title="Copy tracking link"
                                    onClick={() => {
                                      void copyOrderTrackingUrl(row.tracking_number).then(() => {
                                        setCopiedTracking(row.tracking_number);
                                        setTimeout(() => setCopiedTracking(null), 1500);
                                      });
                                    }}
                                  >
                                    {copiedTracking === row.tracking_number ? (
                                      <Check className="size-3.5 text-status-success-ink" strokeWidth={1.5} />
                                    ) : (
                                      <Copy className="size-3.5" strokeWidth={1.5} />
                                    )}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 rounded-full px-3.5 tp-press"
                                    aria-label={`View details for ${row.tracking_number}`}
                                    data-testid={`dashboard-order-details-btn-${row.parcel_id}`}
                                    onClick={() =>
                                      setSelected({ id: row.parcel_id, trackingNumber: row.tracking_number })
                                    }
                                  >
                                    Details
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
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
                            <ChevronLeft className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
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
                            <ChevronRight className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Compact Right Sidebar: Account Summary & Developer Shortcuts */}
          <aside className="min-w-0 space-y-5">
            <Card className="rounded-xl border-border bg-surface">
              <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold text-text">Business account</h2>
                </div>
                {profileQuery.data?.status && (
                  <Badge variant={profileQuery.data.status === 'APPROVED' ? 'success' : 'neutral'}>
                    {profileQuery.data.status === 'APPROVED' ? 'Verified' : profileQuery.data.status}
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {profileQuery.isLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-4 w-56" />
                  </div>
                ) : profileQuery.isError ? (
                  <div className="space-y-2">
                    <p className="text-xs text-status-error-ink">{errorMessage(profileQuery.error)}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="merchant-profile-retry-btn"
                      onClick={() => void profileQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : profileQuery.data ? (
                  <>
                    <div>
                      <p className="font-semibold text-text">{profileQuery.data.business_name}</p>
                      {profileQuery.data.contact_email && (
                        <p className="text-xs text-text-muted break-all">{profileQuery.data.contact_email}</p>
                      )}
                      {profileQuery.data.contact_phone && (
                        <p className="font-mono text-xs tabular-nums text-text-muted">
                          {profileQuery.data.contact_phone}
                        </p>
                      )}
                    </div>
                    <div className="rounded-lg border border-border bg-surface-subtle p-3">
                      <p className="text-xs text-text-subtle">Business ID</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <code className="truncate font-mono text-xs tabular-nums text-text">
                          {profileQuery.data.merchant_id}
                        </code>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 shrink-0"
                          aria-label="Copy business ID"
                          onClick={() => {
                            void navigator.clipboard.writeText(profileQuery.data.merchant_id).then(() => {
                              setCopiedId(true);
                              setTimeout(() => setCopiedId(false), 1200);
                            });
                          }}
                        >
                          {copiedId ? (
                            <Check className="size-3.5 text-status-success-ink" strokeWidth={1.5} />
                          ) : (
                            <Copy className="size-3.5" strokeWidth={1.5} />
                          )}
                        </Button>
                      </div>
                    </div>
                  </>
                ) : null}

                <div className="border-t border-border-subtle pt-3 space-y-1.5">
                  <p className="text-xs font-medium text-text-subtle">Store integrations</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button asChild variant="outline" size="sm" className="justify-start gap-1.5 rounded-lg">
                      <Link to="/portal/merchants/api-keys">
                        <Key className="size-3.5 text-primary" strokeWidth={1.5} />
                        API keys
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="justify-start gap-1.5 rounded-lg">
                      <Link to="/portal/merchants/webhooks">
                        <Webhook className="size-3.5 text-primary" strokeWidth={1.5} />
                        Webhooks
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>

      <PortalFooter profile="merchant" />
      {accessToken && <AssistantChat key={`${user.id}:${user.role}`} token={accessToken} role={user.role} />}

      {selected && (
        <OrderDetailDialog
          parcelId={selected.id}
          trackingNumber={selected.trackingNumber}
          token={accessToken}
          onClose={() => {
            setSelected(undefined);
            if (searchParams.has('order')) {
              const next = new URLSearchParams(searchParams);
              next.delete('order');
              setSearchParams(next, { replace: true });
            }
          }}
        />
      )}
    </div>
  );
}
