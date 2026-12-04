import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { UnassignParcelModal } from '../dispatch/UnassignParcelModal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { ApiError } from '../api';
import { Banner, Busy, formatWhen } from '../admin-console/ui';
import { listZoneOptions, type ZoneOption } from '../fleet/fleetApi';
import {
  getParcelTracking,
  type AuthenticatedTracking,
} from '../tracking/trackingApi';
import { ShipmentJourneyDialog } from './ShipmentJourneyDialog';
import {
  getDeliveryHistory,
  getParcelHistory,
  getParcelParticipants,
  listShipments,
  type DeliveryHistoryData,
  type ParcelParticipants,
  type ParcelSummary,
  type ShipmentsData,
} from './shipmentsApi';

const ANY_ZONE = 'ANY';

const STATUS_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'CREATED', label: 'Created' },
  { id: 'ASSIGNED', label: 'Assigned' },
  { id: 'PICKED_UP', label: 'Picked Up' },
  { id: 'IN_TRANSIT', label: 'In Transit' },
  { id: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { id: 'DELIVERED', label: 'Delivered' },
  { id: 'ATTEMPT_FAILED', label: 'Failed' },
  { id: 'RETURNED', label: 'Returned' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

const STATUS_VARIANT: Record<string, 'active' | 'success' | 'neutral' | 'warning' | 'error'> = {
  DELIVERED: 'success',
  OUT_FOR_DELIVERY: 'active',
  IN_TRANSIT: 'active',
  PICKED_UP: 'active',
  ASSIGNED: 'active',
  CREATED: 'neutral',
  ATTEMPT_FAILED: 'warning',
  RETURNED: 'error',
  CANCELLED: 'error',
};

function humanizeStatus(status: string): string {
  return status
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function formatCurrency(cents: number, currency: string): string {
  const major = (cents / 100).toFixed(2);
  return `${currency} ${major}`;
}

interface ShipmentsPanelProps {
  token: string | null;
  onNotice?: (message: string) => void;
}

export const ShipmentsPanel: React.FC<ShipmentsPanelProps> = ({ token, onNotice }) => {
  const { user } = useAuth();
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [selectedZone, setSelectedZone] = useState<string>(ANY_ZONE);
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [data, setData] = useState<ShipmentsData | null>(null);

  // Journey Dialog state
  const [viewingParcel, setViewingParcel] = useState<ParcelSummary | null>(null);
  const [journeyLoading, setJourneyLoading] = useState<boolean>(false);
  const [journeyError, setJourneyError] = useState<ApiError | null>(null);
  const [journeyData, setJourneyData] = useState<AuthenticatedTracking | null>(null);
  const [journeyParticipants, setJourneyParticipants] = useState<ParcelParticipants | null>(null);
  const [journeyParticipantsError, setJourneyParticipantsError] = useState<string | null>(null);
  const [journeyDelivery, setJourneyDelivery] = useState<DeliveryHistoryData | null>(null);
  const [unassignTarget, setUnassignTarget] = useState<ParcelSummary | null>(null);

  // Load zone options once on mount
  useEffect(() => {
    let active = true;
    listZoneOptions()
      .then((z) => {
        if (active) setZones(z);
      })
      .catch(() => {
        // Non-blocking: zone selector remains optional
      });
    return () => {
      active = false;
    };
  }, []);

  const loadShipments = useCallback(
    async (isBackground = false) => {
      if (!isBackground) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      try {
        const res = await listShipments(token, {
          page,
          per_page: pageSize,
          status: selectedStatus,
          zone_id: selectedZone !== ANY_ZONE ? selectedZone : undefined,
        });
        setData(res.data);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err
            : new ApiError(0, 'UNKNOWN', 'Failed to retrieve shipments. Please check your network and try again.'),
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, page, pageSize, selectedStatus, selectedZone],
  );

  useEffect(() => {
    void loadShipments(false);
  }, [loadShipments]);

  // Open journey inspection modal
  const handleOpenJourney = async (parcel: ParcelSummary) => {
    setViewingParcel(parcel);
    setJourneyLoading(true);
    setJourneyError(null);
    setJourneyData(null);
    setJourneyParticipants(null);
    setJourneyParticipantsError(null);
    setJourneyDelivery(null);

    try {
      const [histRes, partRes, delRes] = await Promise.allSettled([
        getParcelHistory(token, parcel.id),
        getParcelParticipants(token, parcel.id),
        getDeliveryHistory(token, parcel.id),
      ]);

      const resolvedParticipants = partRes.status === 'fulfilled' ? partRes.value : null;
      setJourneyParticipants(resolvedParticipants);
      if (partRes.status === 'rejected') {
        const reason = partRes.reason;
        setJourneyParticipantsError(
          reason instanceof ApiError
            ? `Participant details unavailable (${reason.status || reason.code}): ${reason.message}`
            : 'Participant details could not be loaded.',
        );
      }
      setJourneyDelivery(delRes.status === 'fulfilled' ? delRes.value : null);

      if (histRes.status === 'fulfilled') {
        const histData = histRes.value;
        const actorNames = resolvedParticipants?.actor_names ?? {};
        setJourneyData({
          tracking_number: histData.tracking_number,
          parcel_id: histData.parcel_id,
          status: histData.status,
          status_description: humanizeStatus(histData.status),
          destination: {
            city: parcel.dropoff?.city ?? '',
            postal_code: parcel.dropoff?.postal_code ?? '',
            zone_id: parcel.destination_zone_id ?? '',
          },
          milestones: histData.history.map((h) => {
            const actorName = h.actor_id ? actorNames[h.actor_id] : undefined;
            const roleLabel = h.actor_role || h.actor_type;
            return {
              status: h.to_status,
              description:
                h.reason ||
                (h.from_status
                  ? `Transitioned from ${h.from_status} to ${h.to_status}`
                  : 'Shipment created and registered in system'),
              actor_role: actorName ? `${actorName} (${roleLabel})` : roleLabel,
              timestamp: h.occurred_at,
            };
          }),
        });
      } else {
        const tracking = await getParcelTracking(token, parcel.tracking_number);
        setJourneyData(tracking);
      }
    } catch (err) {
      setJourneyError(
        err instanceof ApiError
          ? err
          : new ApiError(0, 'UNKNOWN', 'Failed to retrieve milestone journey for this parcel.'),
      );
    } finally {
      setJourneyLoading(false);
    }
  };

  const handleCloseJourney = () => {
    setViewingParcel(null);
    setJourneyData(null);
    setJourneyParticipants(null);
    setJourneyParticipantsError(null);
    setJourneyDelivery(null);
    setJourneyError(null);
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  return (
    <div className="min-w-0 space-y-6">
      {error && (
        <Banner
          tone="err"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadShipments(false)}
              className="touch:min-h-[44px] text-xs"
            >
              Retry
            </Button>
          }
        >
          {error.message}
        </Banner>
      )}

      {/* Unified Shipments Card */}
      <Card className="min-w-0 rounded-xl border-border">
        <CardHeader className="space-y-4 border-b border-border-subtle pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold">Parcels</CardTitle>
              <CardDescription>
                {data
                  ? `Showing ${data.items.length === 0 ? 0 : (page - 1) * pageSize + 1} to ${Math.min(
                      page * pageSize,
                      data.total,
                    )} of ${data.total} parcels`
                  : 'Loading shipments...'}
              </CardDescription>
            </div>
            {refreshing && (
              <span className="text-xs text-text-muted flex items-center gap-1.5">
                <Busy label="Updating shipments..." />
              </span>
            )}
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            {/* Status Tabs */}
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Shipment status filter">
              {STATUS_FILTERS.map((f) => {
                const isActive = selectedStatus === f.id;
                return (
                  <Button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    variant={isActive ? 'default' : 'ghost'}
                    size="sm"
                    className="touch:min-h-[44px] text-xs font-medium"
                    onClick={() => {
                      if (selectedStatus !== f.id) {
                        setSelectedStatus(f.id);
                        setPage(1);
                      }
                    }}
                  >
                    {f.label}
                  </Button>
                );
              })}
            </div>

            {/* Zone Filter, Page Size, Export & Refresh */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.5} />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by tracking # or city"
                  className="h-9 pl-9 pr-8 text-xs"
                  aria-label="Filter shipments"
                />
                {search && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setSearch('')}
                    className="absolute right-1 top-1/2 size-7 -translate-y-1/2 rounded-full"
                    aria-label="Clear search"
                  >
                    <X className="size-3.5" strokeWidth={1.5} />
                  </Button>
                )}
              </div>
              <Label htmlFor="zone-select" className="text-xs font-medium text-text-muted whitespace-nowrap">
                Zone:
              </Label>
              <Select
                value={selectedZone}
                onValueChange={(val) => {
                  setSelectedZone(val);
                  setPage(1);
                }}
              >
                <SelectTrigger id="zone-select" className="h-9 text-xs min-w-36">
                  <SelectValue placeholder="All zones" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_ZONE}>All zones</SelectItem>
                  {zones.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <NativeSelect
                aria-label="Rows per page"
                value={String(pageSize)}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-9 min-h-0 w-auto text-xs"
              >
                <option value="20">20 / page</option>
                <option value="50">50 / page</option>
                <option value="100">100 / page</option>
              </NativeSelect>
              {data && data.items.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    const headers = ['tracking_number', 'status', 'origin_zone', 'destination_zone', 'dropoff_city', 'weight_kg', 'created_at'];
                    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
                    const lines = [
                      headers.join(','),
                      ...data.items.map((p) =>
                        [
                          p.tracking_number,
                          p.status,
                          p.origin_zone_id ?? '',
                          p.destination_zone_id ?? '',
                          p.dropoff?.city ?? '',
                          String(p.weight?.actual_kg ?? ''),
                          p.created_at,
                        ]
                          .map(esc)
                          .join(','),
                      ),
                    ];
                    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'swiftdrop-shipments.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden sm:inline">Export CSV</span>
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadShipments(true)}
                disabled={loading || refreshing}
                className="flex items-center gap-1.5"
                aria-label="Refresh shipments"
              >
                <RefreshCw size={14} strokeWidth={1.5} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center">
              <EmptyStateVector variant={selectedStatus !== 'ALL' || selectedZone !== ANY_ZONE ? 'no-route-match' : 'no-parcels'} />
              <h3 className="mt-2 text-sm font-semibold text-text">No shipments found</h3>
              <p className="mt-1 max-w-md text-sm text-text-muted">
                {selectedStatus !== 'ALL' || selectedZone !== ANY_ZONE
                  ? 'No parcels match the current status and zone filters. Try selecting a different filter.'
                  : 'No parcels have been created in the system yet.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3">Tracking #</TableHead>
                    <TableHead className="px-3">Status</TableHead>
                    <TableHead className="px-3">Route</TableHead>
                    <TableHead className="px-3">Recipient</TableHead>
                    <TableHead className="px-3">Fee</TableHead>
                    <TableHead className="px-3">Created</TableHead>
                    <TableHead className="px-3 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items
                    .filter((parcel) => {
                      const q = search.trim().toLowerCase();
                      if (!q) return true;
                      return `${parcel.tracking_number} ${parcel.dropoff?.contact_name ?? ''} ${parcel.dropoff?.city ?? ''} ${parcel.destination_zone_id ?? ''}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .map((parcel) => (
                    <TableRow key={parcel.id}>
                      <TableCell className="px-3 font-mono text-xs font-semibold tabular-nums text-text">
                        {parcel.tracking_number}
                      </TableCell>
                      <TableCell className="px-3">
                        <Badge variant={STATUS_VARIANT[parcel.status] ?? 'neutral'}>
                          {humanizeStatus(parcel.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-3">
                        <div className="text-xs space-y-0.5">
                          <div className="flex items-center gap-1 text-text font-medium">
                            <span>{parcel.origin_zone_id}</span>
                            <ArrowRight size={12} className="text-text-muted" aria-hidden="true" />
                            <span>{parcel.destination_zone_id}</span>
                          </div>
                          <div className="text-text-muted">
                            {parcel.dropoff?.city
                              ? `${parcel.dropoff.city} (${parcel.dropoff.postal_code})`
                              : parcel.destination_zone_id}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-3">
                        <div className="text-xs space-y-0.5">
                          <div className="font-medium text-text">{parcel.recipient_name}</div>
                          <div className="text-text-muted tabular-nums">{parcel.recipient_phone}</div>
                        </div>
                      </TableCell>
                      <TableCell className="px-3">
                        <div className="text-xs space-y-0.5">
                          <div className="font-medium text-text">{parcel.service_level}</div>
                          <div className="text-text-muted tabular-nums">
                            {formatCurrency(parcel.delivery_fee_cents ?? 0, parcel.currency ?? 'LKR')}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-3 text-xs text-text-muted whitespace-nowrap tabular-nums">
                        {formatWhen(parcel.created_at)}
                      </TableCell>
                      <TableCell className="px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {parcel.status === 'ASSIGNED' && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="touch:min-h-[44px] text-xs"
                              onClick={() => setUnassignTarget(parcel)}
                              data-testid="shipments-unassign-btn"
                            >
                              Unassign
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="touch:min-h-[44px] text-xs flex items-center gap-1.5"
                            onClick={() => void handleOpenJourney(parcel)}
                          >
                            <Eye size={14} aria-hidden="true" />
                            <span>Journey</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pagination Controls */}
          {data && data.total > 0 && (
            <div className="flex items-center justify-between border-t border-border px-6 py-4">
              <div className="text-xs text-text-muted">
                Page <span className="font-semibold text-text tabular-nums">{page}</span> of{' '}
                <span className="font-semibold text-text tabular-nums">{totalPages}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="touch:min-h-[44px] text-xs flex items-center gap-1"
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  <span>Previous</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="touch:min-h-[44px] text-xs flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <ShipmentJourneyDialog
        parcel={viewingParcel}
        zones={zones}
        isAdmin={user?.role === 'ADMIN'}
        loading={journeyLoading}
        error={journeyError}
        tracking={journeyData}
        participants={journeyParticipants}
        participantsError={journeyParticipantsError}
        deliveryHistory={journeyDelivery}
        onRetry={() => viewingParcel && void handleOpenJourney(viewingParcel)}
        onClose={handleCloseJourney}
      />

      {unassignTarget && (
        <UnassignParcelModal
          token={token}
          parcelId={unassignTarget.id}
          trackingNumber={unassignTarget.tracking_number}
          onClose={() => setUnassignTarget(null)}
          onDone={(msg) => {
            setUnassignTarget(null);
            onNotice?.(msg);
            void loadShipments(false);
          }}
        />
      )}
    </div>
  );
};
