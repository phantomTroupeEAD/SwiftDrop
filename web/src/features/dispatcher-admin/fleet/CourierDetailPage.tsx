import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { ApiError } from '../api';
import { Banner } from '../admin-console/ui';
import { AssignParcelModal } from '../dispatch/AssignParcelModal';
import { UnassignParcelModal } from '../dispatch/UnassignParcelModal';
import {
  getCourierParcels,
  listCouriers,
  listZoneOptions,
  type CourierLoad,
  type CourierParcelCategory,
  type CourierParcelItem,
  type CourierParcelsPage,
  type ZoneOption,
} from './fleetApi';

const SHIFT_LABEL: Record<string, string> = {
  ON_SHIFT: 'On shift',
  OFF_SHIFT: 'Off shift',
  ON_BREAK: 'On break',
  SUSPENDED: 'Suspended',
};

const SHIFT_VARIANT: Record<string, 'success' | 'neutral' | 'warning' | 'error'> = {
  ON_SHIFT: 'success',
  OFF_SHIFT: 'neutral',
  ON_BREAK: 'warning',
  SUSPENDED: 'error',
};

const STATUS_VARIANT: Record<string, 'active' | 'warning' | 'success' | 'error' | 'neutral'> = {
  ASSIGNED: 'active',
  PICKED_UP: 'active',
  IN_TRANSIT: 'active',
  OUT_FOR_DELIVERY: 'warning',
  DELIVERED: 'success',
  CANCELLED: 'error',
  RETURNED: 'error',
  ATTEMPT_FAILED: 'warning',
};

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Colombo',
  });
}

interface CourierDetailPageProps {
  token: string | null;
  courierId: string;
}

export const CourierDetailPage: React.FC<CourierDetailPageProps> = ({ token, courierId }) => {
  const [data, setData] = useState<CourierParcelsPage | null>(null);
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [couriers, setCouriers] = useState<CourierLoad[]>([]);
  const [category, setCategory] = useState<CourierParcelCategory>('ALL');
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);
  const perPage = 20;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unassigning, setUnassigning] = useState<CourierParcelItem | null>(null);
  const [reassigning, setReassigning] = useState<CourierParcelItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCourierParcels(token, courierId, {
        category,
        q: appliedQuery,
        page,
        perPage,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load courier packages."));
    } finally {
      setLoading(false);
    }
  }, [token, courierId, category, appliedQuery, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    listZoneOptions().then(setZones).catch(() => setZones([]));
    listCouriers(token).then(setCouriers).catch(() => setCouriers([]));
  }, [token]);

  const zoneName = useMemo(() => new Map(zones.map((z) => [z.id, z.name])), [zones]);
  const summary = data?.summary;
  const courier = data?.courier;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total_items / data.per_page)) : 1;

  const cards: { id: CourierParcelCategory; label: string; count: number; hint: string }[] = [
    { id: 'ASSIGNED', label: 'Assigned', count: summary?.assigned ?? 0, hint: 'Waiting for pickup' },
    { id: 'DELIVERING', label: 'Delivering', count: summary?.delivering ?? 0, hint: 'Picked up or in transit' },
    { id: 'DELIVERED', label: 'Delivered', count: summary?.delivered ?? 0, hint: 'Completed deliveries' },
    { id: 'CANCELLED', label: 'Cancelled', count: summary?.cancelled ?? 0, hint: 'Unassigned or cancelled' },
  ];

  const switchCategory = (next: CourierParcelCategory) => {
    setCategory(next);
    setPage(1);
  };

  return (
    <div className="grid gap-5" data-testid="courier-detail-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline" size="sm" className="touch:min-h-[44px]">
          <Link to="/ops/couriers" data-testid="courier-detail-back">
            <ArrowLeft aria-hidden="true" /> Back to Couriers
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh courier packages"
          title="Refresh courier packages"
        >
          <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
        </Button>
      </div>

      {notice && (
        <Banner tone="ok" testId="courier-detail-notice">
          {notice}
        </Banner>
      )}

      {error && (
        <Banner
          tone="err"
          reference={error.correlationId}
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              Retry
            </Button>
          }
        >
          {error.message}
        </Banner>
      )}

      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="grid gap-1">
            {courier ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-2xl">{courier.name || courier.employee_code}</CardTitle>
                  <Badge variant={SHIFT_VARIANT[courier.status] ?? 'neutral'}>
                    {SHIFT_LABEL[courier.status] ?? courier.status}
                  </Badge>
                </div>
                <CardDescription className="font-mono text-xs">
                  {courier.employee_code} · {courier.vehicle_type} · {zoneName.get(courier.current_zone_id) ?? (courier.current_zone_id || 'Unassigned zone')} · Active load {courier.active_assignments} / {courier.max_capacity}
                </CardDescription>
              </>
            ) : (
              <>
                <Skeleton className="h-7 w-48" />
                <Skeleton className="h-4 w-72" />
              </>
            )}
          </div>
        </CardHeader>
      </Card>

      <section aria-label="Package summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => {
          const active = category === c.id;
          return (
            <Button
              key={c.id}
              type="button"
              variant="outline"
              onClick={() => switchCategory(active ? 'ALL' : c.id)}
              className={`h-auto w-full flex-col items-start gap-0.5 rounded-md p-4 text-left font-normal ${
                active ? 'border-primary bg-surface-subtle' : 'bg-surface'
              }`}
              data-testid={`courier-summary-${c.id.toLowerCase()}`}
            >
              <span className="text-xs font-medium uppercase tracking-wider text-text-muted">{c.label}</span>
              <span className="mt-1 font-mono text-2xl font-bold tabular-nums">{summary ? c.count : '—'}</span>
              <span className="mt-0.5 text-xs text-text-muted">{c.hint}</span>
            </Button>
          );
        })}
      </section>

      <Card>
        <CardHeader className="grid gap-4 space-y-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs value={category} onValueChange={(v) => switchCategory(v as CourierParcelCategory)}>
              <TabsList aria-label="Package status filter">
                <TabsTrigger value="ALL">All ({summary?.total ?? 0})</TabsTrigger>
                <TabsTrigger value="ASSIGNED">Assigned ({summary?.assigned ?? 0})</TabsTrigger>
                <TabsTrigger value="DELIVERING">Delivering ({summary?.delivering ?? 0})</TabsTrigger>
                <TabsTrigger value="DELIVERED">Delivered ({summary?.delivered ?? 0})</TabsTrigger>
                <TabsTrigger value="CANCELLED">Cancelled ({summary?.cancelled ?? 0})</TabsTrigger>
              </TabsList>
            </Tabs>

            <form
              className="flex w-full items-center gap-2 sm:w-72"
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedQuery(query);
                setPage(1);
              }}
            >
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true" />
                <Input
                  type="search"
                  className="pl-9"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tracking #, recipient or city"
                  aria-label="Search courier packages"
                  data-testid="courier-packages-search"
                />
              </div>
              <Button type="submit" variant="outline" size="sm">
                Search
              </Button>
            </form>
          </div>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-4">
          {loading && !data ? (
            <div className="grid gap-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-10 text-center" data-testid="courier-packages-empty">
              <EmptyStateVector variant={category === 'ALL' && !appliedQuery ? 'no-parcels' : 'no-route-match'} />
              <CardTitle>No packages found</CardTitle>
              <CardDescription>
                {category === 'ALL' && !appliedQuery
                  ? 'This courier has not been assigned any packages yet.'
                  : 'Try another status tab or clear your search filter.'}
              </CardDescription>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table aria-label="Courier packages" data-testid="courier-packages-table" className="min-w-max">
                <TableHeader>
                  <TableRow>
                    <TableHead>Parcel</TableHead>
                    <TableHead>Recipient &amp; Destination</TableHead>
                    <TableHead>Timeline &amp; Notes</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const canModify = item.category === 'ASSIGNED' && item.parcel_status === 'ASSIGNED';
                    return (
                      <TableRow key={`${item.parcel_id}-${item.assigned_at}`} data-testid="courier-package-row">
                        <TableCell>
                          <div className="font-mono font-medium tabular-nums">{item.tracking_number}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge variant={STATUS_VARIANT[item.parcel_status] ?? 'neutral'}>
                              {item.parcel_status.replace(/_/g, ' ')}
                            </Badge>
                            {item.category === 'CANCELLED' && item.assignment_status !== 'ACTIVE' && (
                              <Badge variant="neutral">{item.assignment_status}</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{item.recipient_name || <span className="text-text-muted">Unnamed</span>}</div>
                          <div className="text-xs text-text-muted">
                            {item.recipient_city || 'No city'} · <span className="font-mono tabular-nums">{item.weight_kg} kg</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-mono text-xs tabular-nums">Assigned {formatDate(item.assigned_at)}</div>
                          {item.ended_at && (
                            <div className="font-mono text-xs text-text-muted tabular-nums">Ended {formatDate(item.ended_at)}</div>
                          )}
                          {item.notes && <div className="mt-0.5 max-w-xs truncate text-xs text-text-muted">{item.notes}</div>}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {canModify && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="touch:min-h-[44px]"
                                  onClick={() => setReassigning(item)}
                                >
                                  Reassign
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="touch:min-h-[44px]"
                                  onClick={() => setUnassigning(item)}
                                >
                                  Unassign
                                </Button>
                              </>
                            )}
                            <Button asChild size="sm" variant="ghost" className="touch:min-h-[44px]">
                              <Link to={`/ops/tracking?tracking=${encodeURIComponent(item.tracking_number)}`}>Track</Link>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {data && data.total_items > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-text-muted">
              <span className="tabular-nums">
                Page {page} of {totalPages} · {data.total_items} {data.total_items === 1 ? 'package' : 'packages'}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loading || page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft aria-hidden="true" /> Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loading || page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {reassigning && courier && (
        <AssignParcelModal
          token={token}
          mode="reassign"
          currentCourierId={courier.courier_id}
          parcel={{
            id: reassigning.parcel_id,
            tracking_number: reassigning.tracking_number,
            weight_kg: reassigning.weight_kg,
            recipient_city: reassigning.recipient_city,
            status: reassigning.parcel_status,
            created_at: reassigning.assigned_at,
          }}
          couriers={couriers}
          stillWaiting
          onClose={() => setReassigning(null)}
          onDone={(msg) => {
            setReassigning(null);
            setNotice(msg);
            void load();
          }}
          onStale={() => void load()}
        />
      )}

      {unassigning && courier && (
        <UnassignParcelModal
          token={token}
          parcelId={unassigning.parcel_id}
          trackingNumber={unassigning.tracking_number}
          courierLabel={courier.name || courier.employee_code}
          onClose={() => setUnassigning(null)}
          onDone={(msg) => {
            setUnassigning(null);
            setNotice(msg);
            void load();
          }}
        />
      )}
    </div>
  );
};
