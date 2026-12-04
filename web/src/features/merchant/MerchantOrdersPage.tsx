import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Checkbox } from '@/shared/components/ui/checkbox';
import { Input } from '@/shared/components/ui/input';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { errorMessage, formatZoneName, statusLabel } from '@/features/customer-merchant/portal/api';
import { PortalLayout, PortalStatus } from '@/features/customer-merchant/portal/PortalLayout';
import { OrderDetailDialog } from '@/features/customer-merchant/portal/OrderDetailDialog';
import {
  formatLkr,
  type MerchantOrder,
  useMerchantOrders,
  useMerchantProfile,
} from './merchantApi';
import { WaybillLabelSheet, type WaybillLabelItem } from './WaybillLabelSheet';

type SortOption = 'newest' | 'oldest' | 'status' | 'city';

function downloadCsv(orders: MerchantOrder[], filename: string) {
  const headers = [
    'tracking_number',
    'merchant_reference',
    'status',
    'service_level',
    'recipient_name',
    'dropoff_city',
    'destination_zone_id',
    'fee',
    'created_at',
  ];
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const lines = [
    headers.join(','),
    ...orders.map((o) =>
      [
        o.tracking_number,
        o.merchant_reference ?? '',
        o.status,
        o.service_level ?? 'STANDARD',
        o.recipient_name ?? '',
        o.dropoff_city ?? '',
        o.destination_zone_id ?? '',
        o.fee ? formatLkr(o.fee.amount_minor, o.fee.currency) : '',
        o.created_at,
      ]
        .map((v) => escape(String(v)))
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function MerchantOrdersPage() {
  const { accessToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const ordersQuery = useMerchantOrders(accessToken);
  const profileQuery = useMerchantProfile(accessToken);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<{ parcel_id: string; tracking_number: string }>();
  const [labelItems, setLabelItems] = useState<WaybillLabelItem[]>([]);
  const [copiedTrackingIds, setCopiedTrackingIds] = useState(false);

  useEffect(() => {
    const orderParam = searchParams.get('order')?.trim();
    if (!orderParam) return;
    setSelectedOrder((current) =>
      current?.parcel_id === orderParam ? current : { parcel_id: orderParam, tracking_number: '' },
    );
  }, [searchParams]);

  const orders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data]);
  const statuses = useMemo(() => [...new Set(orders.map((o) => o.status))], [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orders.filter((order) => {
      if (status && order.status !== status) return false;
      if (!q) return true;
      return [
        order.tracking_number,
        order.merchant_reference,
        order.recipient_name,
        order.dropoff_city,
        order.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') return Date.parse(a.created_at) - Date.parse(b.created_at);
      if (sortBy === 'status') return a.status.localeCompare(b.status);
      if (sortBy === 'city') return (a.dropoff_city ?? '').localeCompare(b.dropoff_city ?? '');
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
    return sorted;
  }, [orders, search, status, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const visibleOrders = filtered.slice(start, start + pageSize);

  const visibleIds = visibleOrders.map((o) => o.parcel_id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const selectedOrders = orders.filter((o) => selectedIds.includes(o.parcel_id));

  const toLabelItems = (items: MerchantOrder[]): WaybillLabelItem[] =>
    items.map((o) => ({
      parcelId: o.parcel_id,
      trackingNumber: o.tracking_number,
      merchantReference: o.merchant_reference,
      serviceLevel: o.service_level,
      feeFormatted: o.fee ? formatLkr(o.fee.amount_minor, o.fee.currency) : undefined,
      pickupName: profileQuery.data?.business_name,
      pickupPhone: profileQuery.data?.contact_phone,
      pickupCity: profileQuery.data?.address?.city,
      dropoffName: o.recipient_name,
      dropoffCity: o.dropoff_city,
      dropoffZoneId: o.destination_zone_id,
    }));

  return (
    <PortalLayout title="Orders" profile="merchant">
      {ordersQuery.isError && (
        <Card className="mb-6 border-status-error-border bg-status-error-bg">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div role="alert" className="flex items-center gap-2 text-sm text-status-error-ink">
              <AlertCircle className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>{errorMessage(ordersQuery.error)}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              data-testid="merchant-retry-btn"
              onClick={() => void ordersQuery.refetch()}
            >
              <RefreshCw className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {ordersQuery.isLoading && (
        <Card role="status" aria-label="Loading merchant orders">
          <CardHeader className="space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </CardContent>
        </Card>
      )}

      {!ordersQuery.isLoading && !ordersQuery.isError && (
        <Card className="rounded-xl border-border bg-surface">
          <CardHeader className="flex flex-col gap-4 border-b border-border-subtle sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Package className="size-5 text-primary" strokeWidth={1.5} aria-hidden="true" />
                <CardTitle className="text-lg">Orders</CardTitle>
              </div>
              <CardDescription className="tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'order' : 'orders'}
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm" className="gap-1.5 rounded-full px-4 tp-press">
                <Link to="/portal/merchants/new">
                  <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  Create order
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="gap-1.5 rounded-full px-4 tp-press">
                <Link to="/portal/merchants/import">
                  <FileSpreadsheet className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  Upload CSV
                </Link>
              </Button>
              {filtered.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 rounded-full px-3"
                  onClick={() => downloadCsv(filtered, 'swiftdrop-orders.csv')}
                >
                  <Download className="size-4" strokeWidth={1.5} aria-hidden="true" />
                  Export CSV
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {/* Search & Filters */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <Input
                  id="merchant-order-search"
                  type="search"
                  placeholder="Search tracking #, order ref, recipient, or city"
                  className="pl-9 pr-9"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  data-testid="merchant-order-search"
                />
                {search && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearch('');
                      setPage(1);
                    }}
                    className="absolute right-1 top-1/2 size-8 -translate-y-1/2 rounded-full"
                  >
                    <X className="size-3.5" strokeWidth={1.5} />
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <NativeSelect
                  id="merchant-order-filter"
                  aria-label="Filter by status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                  data-testid="merchant-order-filter"
                  className="w-auto"
                >
                  <option value="">All statuses</option>
                  {statuses.map((item) => (
                    <option key={item} value={item}>
                      {statusLabel(item)}
                    </option>
                  ))}
                </NativeSelect>

                <NativeSelect
                  aria-label="Sort orders"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as SortOption)}
                  className="w-auto"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="status">Status</option>
                  <option value="city">City</option>
                </NativeSelect>

                <NativeSelect
                  aria-label="Rows per page"
                  value={String(pageSize)}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                  className="w-auto"
                >
                  <option value="20">20 / page</option>
                  <option value="50">50 / page</option>
                  <option value="100">100 / page</option>
                </NativeSelect>
              </div>
            </div>

            {filtered.length ? (
              <>
                {/* Mobile Cards (< md) */}
                <div className="divide-y divide-border-subtle rounded-xl border border-border md:hidden">
                  {visibleOrders.map((order) => {
                    const checked = selectedIds.includes(order.parcel_id);
                    return (
                      <div key={order.parcel_id} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(val) =>
                                setSelectedIds((prev) =>
                                  val
                                    ? [...prev, order.parcel_id]
                                    : prev.filter((id) => id !== order.parcel_id),
                                )
                              }
                              aria-label={`Select ${order.tracking_number}`}
                            />
                            <Link
                              to={`/portal/tracking/${encodeURIComponent(order.tracking_number)}`}
                              className="truncate font-mono text-sm font-semibold tabular-nums text-primary hover:underline"
                            >
                              {order.tracking_number}
                            </Link>
                          </div>
                          <PortalStatus status={order.status} />
                        </div>

                        <div className="space-y-0.5 text-xs text-text-muted">
                          <p className="text-sm font-medium text-text">
                            {[order.recipient_name, order.dropoff_city].filter(Boolean).join(', ') || '—'}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 font-mono tabular-nums">
                            {order.merchant_reference && <span>Ref: {order.merchant_reference}</span>}
                            <span>{new Date(order.created_at).toLocaleDateString('en-LK')}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="flex-1 gap-1.5 rounded-full"
                            onClick={() => setLabelItems(toLabelItems([order]))}
                          >
                            <Printer className="size-3.5" strokeWidth={1.5} />
                            Label
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="flex-1 rounded-full"
                            onClick={() =>
                              setSelectedOrder({
                                parcel_id: order.parcel_id,
                                tracking_number: order.tracking_number,
                              })
                            }
                          >
                            Details
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= md) */}
                <div
                  className="hidden overflow-x-auto rounded-xl border border-border md:block"
                  tabIndex={0}
                  role="region"
                  aria-label="Orders table"
                >
                  <Table aria-label="Merchant orders" data-testid="merchant-order-table">
                    <TableHeader>
                      <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
                        <TableHead className="w-10">
                          <Checkbox
                            checked={allVisibleSelected}
                            onCheckedChange={(val) =>
                              setSelectedIds((prev) =>
                                val
                                  ? Array.from(new Set([...prev, ...visibleIds]))
                                  : prev.filter((id) => !visibleIds.includes(id)),
                              )
                            }
                            aria-label="Select all orders on this page"
                          />
                        </TableHead>
                        <TableHead>Tracking number</TableHead>
                        <TableHead>Order ref</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Recipient</TableHead>
                        <TableHead>Area</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleOrders.map((order) => {
                        const checked = selectedIds.includes(order.parcel_id);
                        return (
                          <TableRow key={order.parcel_id}>
                            <TableCell>
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(val) =>
                                  setSelectedIds((prev) =>
                                    val
                                      ? [...prev, order.parcel_id]
                                      : prev.filter((id) => id !== order.parcel_id),
                                  )
                                }
                                aria-label={`Select ${order.tracking_number}`}
                              />
                            </TableCell>
                            <TableCell className="font-mono text-xs font-medium tabular-nums">
                              <Link
                                to={`/portal/tracking/${encodeURIComponent(order.tracking_number)}`}
                                className="text-primary hover:underline"
                              >
                                {order.tracking_number}
                              </Link>
                            </TableCell>
                            <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                              {order.merchant_reference || '—'}
                            </TableCell>
                            <TableCell>
                              <PortalStatus status={order.status} />
                            </TableCell>
                            <TableCell className="text-sm text-text">
                              {[order.recipient_name, order.dropoff_city].filter(Boolean).join(', ') || '—'}
                            </TableCell>
                            <TableCell className="text-xs text-text-muted">
                              {order.destination_zone_id ? formatZoneName(order.destination_zone_id) : '—'}
                            </TableCell>
                            <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                              {new Date(order.created_at).toLocaleDateString('en-LK')}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-8 rounded-full text-text-muted hover:text-text"
                                  aria-label={`Print label for ${order.tracking_number}`}
                                  title="Print QR label"
                                  onClick={() => setLabelItems(toLabelItems([order]))}
                                >
                                  <Printer className="size-3.5" strokeWidth={1.5} />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-8 rounded-full px-3.5 tp-press"
                                  aria-label={`View details for ${order.tracking_number}`}
                                  data-testid={`merchant-order-details-btn-${order.parcel_id}`}
                                  onClick={() =>
                                    setSelectedOrder({
                                      parcel_id: order.parcel_id,
                                      tracking_number: order.tracking_number,
                                    })
                                  }
                                >
                                  Details
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface-subtle px-6 py-10 text-center">
                <EmptyStateVector variant={orders.length ? 'no-route-match' : 'no-parcels'} />
                <div className="space-y-1">
                  <p role="status" className="text-sm font-medium text-text" data-testid="merchant-order-empty">
                    {orders.length ? 'No orders match your filters' : 'No orders yet'}
                  </p>
                  <p className="text-xs text-text-muted">
                    {orders.length
                      ? 'Try clearing your search or selecting all statuses'
                      : 'Create your first order or upload a CSV spreadsheet'}
                  </p>
                </div>
                {orders.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="merchant-order-reset-btn"
                    onClick={() => {
                      setSearch('');
                      setStatus('');
                      setPage(1);
                    }}
                  >
                    Reset filters
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button asChild size="sm" className="rounded-full px-4">
                      <Link to="/portal/merchants/new">Create order</Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="rounded-full px-4">
                      <Link to="/portal/merchants/import">Upload CSV</Link>
                    </Button>
                  </div>
                )}
              </div>
            )}

            {pageCount > 1 && (
              <nav className="flex items-center justify-between border-t border-border pt-4" aria-label="Order pages">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                <span role="status" className="font-mono text-xs tabular-nums text-text-muted">
                  Page {currentPage} of {pageCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === pageCount}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </nav>
            )}
          </CardContent>
        </Card>
      )}

      {/* Floating Batch Action Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed inset-x-0 bottom-6 z-30 px-4 pointer-events-none">
          <div className="mx-auto max-w-2xl pointer-events-auto rounded-2xl border border-chrome-line bg-chrome text-chrome-foreground shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 tp-fade-up">
            <div className="flex items-center gap-2">
              <Badge variant="active" className="font-mono tabular-nums">
                {selectedIds.length}
              </Badge>
              <span className="text-sm font-medium">selected</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="gap-1.5 rounded-full px-4 tp-press"
                onClick={() => setLabelItems(toLabelItems(selectedOrders))}
              >
                <Printer className="size-3.5" strokeWidth={1.5} />
                Print labels
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="gap-1.5 rounded-full px-3.5 tp-press"
                onClick={() => downloadCsv(selectedOrders, 'swiftdrop-selected-orders.csv')}
              >
                <Download className="size-3.5" strokeWidth={1.5} />
                Export CSV
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 rounded-full text-chrome-foreground hover:bg-chrome-hover"
                onClick={() => {
                  const text = selectedOrders.map((o) => o.tracking_number).join('\n');
                  void navigator.clipboard.writeText(text).then(() => {
                    setCopiedTrackingIds(true);
                    setTimeout(() => setCopiedTrackingIds(false), 1500);
                  });
                }}
              >
                {copiedTrackingIds ? (
                  <Check className="size-3.5 text-chrome-accent" strokeWidth={1.5} />
                ) : (
                  <Copy className="size-3.5" strokeWidth={1.5} />
                )}
                {copiedTrackingIds ? 'Copied' : 'Copy IDs'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full text-chrome-muted hover:bg-chrome-hover hover:text-chrome-foreground"
                onClick={() => setSelectedIds([])}
              >
                Clear
              </Button>
            </div>
          </div>
        </div>
      )}

      {selectedOrder && (
        <OrderDetailDialog
          parcelId={selectedOrder.parcel_id}
          trackingNumber={selectedOrder.tracking_number}
          token={accessToken}
          onClose={() => {
            setSelectedOrder(undefined);
            if (searchParams.has('order')) {
              const next = new URLSearchParams(searchParams);
              next.delete('order');
              setSearchParams(next, { replace: true });
            }
          }}
        />
      )}

      {labelItems.length > 0 && (
        <WaybillLabelSheet labels={labelItems} onClose={() => setLabelItems([])} />
      )}
    </PortalLayout>
  );
}
