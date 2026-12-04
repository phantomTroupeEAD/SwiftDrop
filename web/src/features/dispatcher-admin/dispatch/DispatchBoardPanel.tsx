import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, RefreshCw, Search, Sparkles, Truck, Users, X } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Checkbox } from '@/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { statusLabel } from '@/features/customer-merchant/portal/api';
import { cn } from '@/shared/lib/utils';
import { ApiError } from '../api';
import { Banner, FieldHint } from '../admin-console/ui';
import { listZoneOptions, type CourierLoad, type ZoneOption } from '../fleet/fleetApi';
import { AssignParcelModal, SHIFT_LABEL, whyNot } from './AssignParcelModal';
import {
  assignParcel,
  getBoard,
  rescheduleParcel,
  waitedFor,
  type AssignedParcel,
  type DispatchBoard,
  type WaitingParcel,
} from './dispatchApi';
import { UnassignParcelModal } from './UnassignParcelModal';

export const POLL_MS = 30_000;
const ANY = 'ANY';
const TIP_KEY = 'swiftdrop-dispatch-tip-dismissed-v1';

const SHIFT_VARIANT: Record<string, 'success' | 'neutral' | 'warning' | 'error'> = {
  ON_SHIFT: 'success',
  OFF_SHIFT: 'neutral',
  ON_BREAK: 'warning',
  SUSPENDED: 'error',
};

function clock(d: Date): string {
  return d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Colombo',
  });
}

function slaUrgency(createdAt: string, now: Date): 'normal' | 'warning' | 'overdue' {
  const diffHours = (now.getTime() - Date.parse(createdAt)) / 3_600_000;
  if (!Number.isFinite(diffHours)) return 'normal';
  if (diffHours >= 6) return 'overdue';
  if (diffHours >= 2) return 'warning';
  return 'normal';
}

interface DispatchBoardPanelProps {
  token: string | null;
  onNotice: (message: string) => void;
}

export const DispatchBoardPanel: React.FC<DispatchBoardPanelProps> = ({ token, onNotice }) => {
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [zone, setZone] = useState(ANY);
  const [board, setBoard] = useState<DispatchBoard | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [assigning, setAssigning] = useState<WaitingParcel | null>(null);
  const [unassigning, setUnassigning] = useState<AssignedParcel | null>(null);
  const [reassigning, setReassigning] = useState<AssignedParcel | null>(null);
  const [now, setNow] = useState(() => new Date());

  const [waitingSearch, setWaitingSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [courierSearch, setCourierSearch] = useState('');
  const [waitingFilter, setWaitingFilter] = useState<'all' | 'failed'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchCourierId, setBatchCourierId] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [autoPlanOpen, setAutoPlanOpen] = useState(false);
  const [autoPlanBusy, setAutoPlanBusy] = useState(false);
  const [quickAssignId, setQuickAssignId] = useState<string | null>(null);

  const [tipDismissed, setTipDismissed] = useState(() => {
    try {
      return localStorage.getItem(TIP_KEY) === '1';
    } catch {
      return false;
    }
  });

  const latest = useRef(0);
  const zoneRef = useRef(zone);
  zoneRef.current = zone;
  const loadedRef = useRef<Date | null>(null);
  loadedRef.current = loadedAt;

  const load = useCallback(
    async (zoneId: string) => {
      const mine = ++latest.current;
      setRefreshing(true);
      try {
        const next = await getBoard(token, zoneId === ANY ? undefined : zoneId);
        if (mine !== latest.current) return;
        setBoard(next);
        setLoadedAt(new Date());
        setError(null);
      } catch (err) {
        if (mine !== latest.current) return;
        setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load the dispatch board. Try again."));
      } finally {
        if (mine === latest.current) {
          setRefreshing(false);
          setInitialLoading(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    setInitialLoading(true);
    setBoard(null);
    setSelectedIds([]);
    void load(zone);
  }, [load, zone]);

  useEffect(() => {
    listZoneOptions()
      .then(setZones)
      .catch(() => setZones([]));
  }, []);

  useEffect(() => {
    if (assigning || unassigning || reassigning || batchOpen || autoPlanOpen) return;
    const tick = () => {
      setNow(new Date());
      if (!document.hidden) void load(zoneRef.current);
    };
    const timer = window.setInterval(tick, POLL_MS);
    const onVisible = () => {
      if (document.hidden) return;
      const last = loadedRef.current;
      if (!last || Date.now() - last.getTime() >= POLL_MS) tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [assigning, unassigning, reassigning, batchOpen, autoPlanOpen, load]);

  const zoneName = useMemo(() => new Map(zones.map((z) => [z.id, z.name])), [zones]);
  const parcels = useMemo(() => board?.parcels ?? [], [board?.parcels]);
  const assigned = useMemo(() => board?.assigned ?? [], [board?.assigned]);
  const couriers = useMemo(() => board?.couriers ?? [], [board?.couriers]);

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => parcels.some((p) => p.id === id)));
  }, [parcels]);

  const sortedParcels = useMemo(() => {
    const q = waitingSearch.trim().toLowerCase();
    const list = parcels.filter((p) => {
      if (waitingFilter === 'failed' && p.status !== 'ATTEMPT_FAILED') return false;
      if (!q) return true;
      return `${p.tracking_number} ${p.recipient_city ?? ''}`.toLowerCase().includes(q);
    });
    const failed = list.filter((p) => p.status === 'ATTEMPT_FAILED');
    const regular = list.filter((p) => p.status !== 'ATTEMPT_FAILED');
    return [...failed, ...regular];
  }, [parcels, waitingFilter, waitingSearch]);

  const filteredActive = useMemo(() => {
    const q = activeSearch.trim().toLowerCase();
    if (!q) return assigned;
    return assigned.filter((p) =>
      `${p.tracking_number} ${p.recipient_city ?? ''} ${p.courier_name ?? ''} ${p.employee_code ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [assigned, activeSearch]);

  const filteredCouriers = useMemo(() => {
    const q = courierSearch.trim().toLowerCase();
    if (!q) return couriers;
    return couriers.filter((c) =>
      `${c.courier_name ?? ''} ${c.employee_code ?? ''} ${zoneName.get(c.current_zone_id) ?? c.current_zone_id ?? ''} ${c.status}`
        .toLowerCase()
        .includes(q),
    );
  }, [couriers, courierSearch, zoneName]);

  const failedCount = useMemo(() => parcels.filter((p) => p.status === 'ATTEMPT_FAILED').length, [parcels]);
  const eligibleCouriers = useMemo(
    () =>
      [...couriers]
        .filter((c) => whyNot(c) === null)
        .sort((a, b) => {
          const ar = a.max_capacity > 0 ? (a.active_count ?? 0) / a.max_capacity : 1;
          const br = b.max_capacity > 0 ? (b.active_count ?? 0) / b.max_capacity : 1;
          return ar - br;
        }),
    [couriers],
  );
  const onShift = couriers.filter((c) => c.status === 'ON_SHIFT').length;
  const freeCapacity = useMemo(
    () =>
      couriers
        .filter((c) => c.status === 'ON_SHIFT')
        .reduce((sum, c) => sum + Math.max(0, c.max_capacity - (c.active_count ?? 0)), 0),
    [couriers],
  );

  const stale = error !== null && board !== null;
  const blocked = error !== null && board === null;

  const allVisibleSelected =
    sortedParcels.length > 0 && sortedParcels.every((p) => selectedIds.includes(p.id));
  const selectedParcels = parcels.filter((p) => selectedIds.includes(p.id));

  // Human-in-the-loop auto-balance proposal
  const autoPlan = useMemo(() => {
    const loads = new Map<string, { courier: CourierLoad; remaining: number }>();
    for (const c of eligibleCouriers) {
      const rem = Math.max(0, c.max_capacity - (c.active_count ?? 0));
      if (rem > 0) loads.set(c.user_id, { courier: c, remaining: rem });
    }
    const allocations: Array<{ parcel: WaitingParcel; courier: CourierLoad }> = [];
    for (const parcel of sortedParcels) {
      let best: { courier: CourierLoad; remaining: number } | undefined;
      for (const entry of loads.values()) {
        if (entry.remaining <= 0) continue;
        if (!best || entry.remaining > best.remaining) best = entry;
      }
      if (!best) break;
      allocations.push({ parcel, courier: best.courier });
      best.remaining -= 1;
    }
    return allocations;
  }, [eligibleCouriers, sortedParcels]);

  const executeBatchAssign = async (allocations: Array<{ parcel: WaitingParcel; courier: CourierLoad }>) => {
    let ok = 0;
    let fail = 0;
    const CHUNK = 5;
    for (let i = 0; i < allocations.length; i += CHUNK) {
      const slice = allocations.slice(i, i + CHUNK);
      await Promise.all(
        slice.map(async ({ parcel, courier }) => {
          try {
            if (parcel.status === 'ATTEMPT_FAILED') {
              await rescheduleParcel(token, parcel.id, { courier_id: courier.user_id, notes: '' });
            } else {
              await assignParcel(token, { parcel_id: parcel.id, courier_id: courier.user_id, notes: '' }, crypto.randomUUID());
            }
            ok++;
          } catch {
            fail++;
          }
        }),
      );
    }
    return { ok, fail };
  };

  const handleBatchSubmit = async () => {
    const courier = couriers.find((c) => c.user_id === batchCourierId);
    if (!courier) {
      setBatchError('Choose an on-shift courier');
      return;
    }
    const remaining = Math.max(0, courier.max_capacity - (courier.active_count ?? 0));
    if (selectedParcels.length > remaining) {
      setBatchError(
        `${courier.courier_name || courier.employee_code} only has ${remaining} free slots. Select fewer parcels or use Auto-balance`,
      );
      return;
    }
    setBatchError('');
    setBatchBusy(true);
    try {
      const { ok, fail } = await executeBatchAssign(
        selectedParcels.map((parcel) => ({ parcel, courier })),
      );
      setBatchOpen(false);
      setSelectedIds([]);
      onNotice(
        fail > 0
          ? `Assigned ${ok} parcels (${fail} could not be assigned)`
          : `Assigned ${ok} parcels to ${courier.courier_name || courier.employee_code}`,
      );
      void load(zoneRef.current);
    } finally {
      setBatchBusy(false);
    }
  };

  const handleConfirmAutoPlan = async () => {
    if (autoPlan.length === 0) return;
    setAutoPlanBusy(true);
    try {
      const { ok, fail } = await executeBatchAssign(autoPlan);
      setAutoPlanOpen(false);
      setSelectedIds([]);
      onNotice(
        fail > 0
          ? `Auto-assigned ${ok} parcels (${fail} skipped)`
          : `Auto-assigned ${ok} parcels across ${new Set(autoPlan.map((a) => a.courier.user_id)).size} couriers`,
      );
      void load(zoneRef.current);
    } finally {
      setAutoPlanBusy(false);
    }
  };

  const handleQuickAssign = async (parcel: WaitingParcel, courier: CourierLoad) => {
    setQuickAssignId(parcel.id);
    try {
      if (parcel.status === 'ATTEMPT_FAILED') {
        await rescheduleParcel(token, parcel.id, { courier_id: courier.user_id, notes: '' });
      } else {
        await assignParcel(token, { parcel_id: parcel.id, courier_id: courier.user_id, notes: '' }, crypto.randomUUID());
      }
      onNotice(`Assigned ${parcel.tracking_number} to ${courier.courier_name || courier.employee_code}`);
      void load(zoneRef.current);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't assign parcel. Try again"));
    } finally {
      setQuickAssignId(null);
    }
  };

  const bestFitCourier = eligibleCouriers[0];

  const closeAssign = () => {
    setAssigning(null);
    void load(zoneRef.current);
  };

  return (
    <>
      {/* Unified Minimal Toolbar + Telemetry Strip */}
      {!blocked && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3" role="region" aria-label="Board settings">
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-56">
                <Select value={zone} onValueChange={setZone}>
                  <SelectTrigger id="dispatch-zone" data-testid="dispatch-zone" aria-label="Filter by zone" className="bg-surface">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>All zones</SelectItem>
                    {zones.map((z) => (
                      <SelectItem key={z.id} value={z.id}>
                        {z.name} ({z.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <span className="inline-flex items-center gap-2 text-xs text-text-muted tabular-nums" data-testid="dispatch-updated">
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    stale ? 'bg-status-warning-ink' : loadedAt ? 'bg-status-success-ink' : 'bg-border-strong',
                  )}
                  aria-hidden="true"
                />
                {loadedAt ? `Updated ${clock(loadedAt)}` : 'Loading'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {sortedParcels.length > 1 && eligibleCouriers.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 rounded-full bg-surface px-3.5 tp-press"
                  onClick={() => setAutoPlanOpen(true)}
                  data-testid="dispatch-auto-balance-btn"
                >
                  <Sparkles className="size-3.5 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  Auto-balance ({autoPlan.length})
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="tp-press bg-surface min-h-10 min-w-10 sm:min-h-9 sm:min-w-9"
                onClick={() => void load(zone)}
                disabled={refreshing}
                aria-label="Refresh the board now"
                title="Refresh the board now"
                data-testid="dispatch-refresh-btn"
              >
                <RefreshCw className={refreshing ? 'animate-spin' : undefined} strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </div>
          </div>

          <section aria-label="Dispatch summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card
              onClick={() => setWaitingFilter('all')}
              className={cn(
                'cursor-pointer rounded-xl bg-surface tp-card-interactive',
                waitingFilter === 'all' ? 'border-primary' : 'border-border',
              )}
            >
              <CardContent className="p-4">
                <p className="text-xs font-medium text-text-muted">Waiting parcels</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">
                  {board ? parcels.length : '—'}
                </p>
              </CardContent>
            </Card>

            <Card
              onClick={() => setWaitingFilter(waitingFilter === 'failed' ? 'all' : 'failed')}
              className={cn(
                'cursor-pointer rounded-xl bg-surface tp-card-interactive',
                waitingFilter === 'failed'
                  ? 'border-status-warning-border'
                  : failedCount > 0
                    ? 'border-status-warning-border bg-status-warning-bg/30'
                    : 'border-border',
              )}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-text-muted">Failed exceptions</p>
                  {failedCount > 0 && (
                    <AlertTriangle className="size-4 text-status-warning-ink" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </div>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">
                  {board ? failedCount : '—'}
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-xl border-border bg-surface">
              <CardContent className="p-4">
                <p className="text-xs font-medium text-text-muted">Couriers on shift</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">
                  {board ? `${onShift} / ${couriers.length}` : '—'}
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-xl border-border bg-surface">
              <CardContent className="p-4">
                <p className="text-xs font-medium text-text-muted">Free fleet capacity</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">
                  {board ? `${freeCapacity} slots` : '—'}
                </p>
              </CardContent>
            </Card>
          </section>

          {!tipDismissed && parcels.length === 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-xs text-text-muted">
              <span>
                Select multiple waiting parcels to assign in bulk, or use <strong className="font-medium text-text">Auto-balance</strong> to split them across on-shift couriers
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2.5 shrink-0 text-xs text-text"
                onClick={() => {
                  setTipDismissed(true);
                  try {
                    localStorage.setItem(TIP_KEY, '1');
                  } catch {
                    // ignore
                  }
                }}
              >
                Got it
              </Button>
            </div>
          )}
        </div>
      )}

      <p className="sr-only" role="status">
        {initialLoading ? 'Loading the dispatch board' : board ? `${parcels.length} parcels waiting, ${couriers.length} couriers` : ''}
      </p>

      {error && (
        <Banner
          tone={stale ? 'attn' : 'err'}
          testId="dispatch-error"
          reference={error.correlationId}
          action={
            <div>
              <Button type="button" variant="outline" size="sm" onClick={() => void load(zone)}>
                Retry
              </Button>
            </div>
          }
        >
          {stale && loadedAt
            ? `Couldn't refresh the board. Showing data from ${clock(loadedAt)}`
            : error.status === 403
              ? 'Your account is not allowed to view the dispatch board'
              : error.message || "Couldn't load the dispatch board. Try again"}
        </Banner>
      )}

      {!blocked && (
        <div className="grid items-start gap-5 xl:grid-cols-5">
          {/* Waiting Parcels */}
          <Card className="min-w-0 rounded-xl border-border xl:col-span-3" role="region" aria-labelledby="dispatch-parcels-title">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle id="dispatch-parcels-title">Waiting parcels</CardTitle>
                  <CardDescription data-testid="dispatch-parcels-summary">
                    {board
                      ? `${sortedParcels.length} of ${parcels.length} waiting — exceptions first, then oldest`
                      : 'Exceptions first, then oldest'}
                  </CardDescription>
                </div>
                {failedCount > 0 && (
                  <Badge variant="warning" className="tabular-nums">
                    <AlertTriangle size={13} strokeWidth={1.5} aria-hidden="true" />
                    {failedCount} {failedCount === 1 ? 'exception' : 'exceptions'}
                  </Badge>
                )}
              </div>

              {parcels.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.5} />
                  <Input
                    value={waitingSearch}
                    onChange={(e) => setWaitingSearch(e.target.value)}
                    placeholder="Filter waiting parcels by tracking # or city"
                    className="pl-9 pr-9 h-9 text-sm"
                  />
                  {waitingSearch && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setWaitingSearch('')}
                      className="absolute right-1 top-1/2 size-7 -translate-y-1/2 rounded-full"
                      aria-label="Clear waiting search"
                    >
                      <X className="size-3.5" strokeWidth={1.5} />
                    </Button>
                  )}
                </div>
              )}
            </CardHeader>

            <CardContent>
              {board && sortedParcels.length === 0 ? (
                <div data-testid="dispatch-parcels-empty" className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-10 text-center">
                  <EmptyStateVector variant="no-parcels" />
                  <CardTitle>{parcels.length === 0 ? 'No parcels waiting' : 'No matching waiting parcels'}</CardTitle>
                  <CardDescription>
                    {parcels.length === 0
                      ? `Every parcel${zone === ANY ? '' : ' in this zone'} has a courier`
                      : 'Clear your search or filter to see all waiting parcels'}
                  </CardDescription>
                </div>
              ) : (
                <div className="max-h-96 overflow-auto">
                  <Table aria-label="Waiting parcels" data-testid="dispatch-parcels-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8 px-2">
                          <Checkbox
                            checked={allVisibleSelected}
                            onCheckedChange={(v) =>
                              setSelectedIds(v ? sortedParcels.map((p) => p.id) : [])
                            }
                            aria-label="Select all waiting parcels"
                          />
                        </TableHead>
                        <TableHead className="px-2">Parcel</TableHead>
                        <TableHead className="px-2">Deliver to</TableHead>
                        <TableHead className="px-2">Waiting</TableHead>
                        <TableHead className="px-2 text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {initialLoading || !board
                        ? [0, 1, 2, 3].map((i) => (
                            <TableRow key={i} aria-hidden="true">
                              <TableCell><Skeleton className="size-4" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                              <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                              <TableCell><Skeleton className="ml-auto h-8 w-20" /></TableCell>
                            </TableRow>
                          ))
                        : sortedParcels.map((p) => {
                            const failed = p.status === 'ATTEMPT_FAILED';
                            const urgency = slaUrgency(p.created_at, now);
                            const checked = selectedIds.includes(p.id);
                            return (
                              <TableRow key={p.id} data-testid="dispatch-parcel-row" className={failed ? 'bg-status-warning-bg/20' : undefined}>
                                <TableCell className="px-2">
                                  <Checkbox
                                    checked={checked}
                                    onCheckedChange={(v) =>
                                      setSelectedIds((prev) =>
                                        v ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                                      )
                                    }
                                    aria-label={`Select parcel ${p.tracking_number}`}
                                  />
                                </TableCell>
                                <TableCell className="px-2">
                                  <div className="font-mono text-xs tabular-nums">{p.tracking_number}</div>
                                  <Badge variant={failed ? 'warning' : 'neutral'} className="mt-1">
                                    {failed ? 'Attempt failed' : 'Waiting'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="px-2">
                                  <div>{p.recipient_city || <span className="text-text-muted">Not recorded</span>}</div>
                                  <div className="font-mono text-xs tabular-nums text-text-muted">{p.weight_kg} kg</div>
                                </TableCell>
                                <TableCell className="whitespace-nowrap px-2">
                                  <Badge
                                    variant={
                                      urgency === 'overdue'
                                        ? 'error'
                                        : urgency === 'warning'
                                          ? 'warning'
                                          : 'neutral'
                                    }
                                    className="font-mono text-xs tabular-nums"
                                  >
                                    {waitedFor(p.created_at, now)}
                                  </Badge>
                                </TableCell>
                                <TableCell className="px-2 text-right">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {bestFitCourier && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        disabled={quickAssignId === p.id}
                                        className="gap-1 rounded-full px-2 text-xs tp-press"
                                        onClick={() => void handleQuickAssign(p, bestFitCourier)}
                                        title={`Quick assign to ${bestFitCourier.courier_name || bestFitCourier.employee_code}`}
                                      >
                                        <ArrowRight className="size-3" strokeWidth={1.5} aria-hidden="true" />
                                        {quickAssignId === p.id
                                          ? 'Assigning'
                                          : (bestFitCourier.courier_name?.split(' ')[0] || bestFitCourier.employee_code)}
                                      </Button>
                                    )}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={failed ? 'outline' : 'default'}
                                      className="tp-press min-h-10 px-2 sm:min-h-8"
                                      onClick={() => setAssigning(p)}
                                      aria-label={`${failed ? 'Reassign' : 'Assign'} parcel ${p.tracking_number}`}
                                      data-testid="dispatch-assign-btn"
                                    >
                                      {failed ? 'Reassign' : 'Assign'}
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
            </CardContent>
          </Card>

          {/* Couriers Panel */}
          <Card className="min-w-0 rounded-xl border-border xl:col-span-2" role="region" aria-labelledby="dispatch-couriers-title">
            <CardHeader className="space-y-3">
              <div>
                <CardTitle id="dispatch-couriers-title">Couriers</CardTitle>
                <CardDescription data-testid="dispatch-couriers-summary">
                  {board ? `${couriers.length} ${couriers.length === 1 ? 'courier' : 'couriers'}, ${onShift} on shift` : 'Shift and workload'}
                </CardDescription>
              </div>
              {couriers.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.5} />
                  <Input
                    value={courierSearch}
                    onChange={(e) => setCourierSearch(e.target.value)}
                    placeholder="Search couriers by name, code, or zone"
                    className="h-9 pl-9 pr-9 text-sm"
                    aria-label="Search couriers"
                  />
                  {courierSearch && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setCourierSearch('')}
                      className="absolute right-1 top-1/2 size-7 -translate-y-1/2 rounded-full"
                      aria-label="Clear courier search"
                    >
                      <X className="size-3.5" strokeWidth={1.5} />
                    </Button>
                  )}
                </div>
              )}
            </CardHeader>
            <CardContent className="grid gap-3">
              {board && couriers.length === 0 ? (
                <div data-testid="dispatch-couriers-empty" className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-12 text-center">
                  <Truck size={24} strokeWidth={1.5} className="text-text-muted" aria-hidden="true" />
                  <CardTitle>No couriers{zone === ANY ? '' : ' in this zone'}</CardTitle>
                  <CardDescription>Add a courier in Fleet so parcels can be assigned</CardDescription>
                  <Button asChild variant="outline" className="mt-2">
                    <Link to="/ops/couriers">Go to Fleet</Link>
                  </Button>
                </div>
              ) : board && filteredCouriers.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-10 text-center">
                  <CardTitle>No matching couriers</CardTitle>
                  <CardDescription>Try another name, employee code, or zone.</CardDescription>
                  <Button type="button" variant="outline" size="sm" className="mt-1" onClick={() => setCourierSearch('')}>
                    Clear search
                  </Button>
                </div>
              ) : initialLoading || !board ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-16" aria-hidden="true" />)
              ) : (
                <ul className="max-h-96 divide-y divide-border-subtle overflow-y-auto pr-1" aria-label="Couriers" data-testid="dispatch-couriers">
                  {filteredCouriers.map((c) => {
                    const known = c.active_count !== null;
                    const count = c.active_count ?? 0;
                    const ratio = known && c.max_capacity > 0 ? Math.min(1, count / c.max_capacity) : 0;
                    const full = whyNot(c) === 'Full';
                    const nearFull = !full && ratio >= 0.8;
                    return (
                      <li key={c.user_id} data-testid="dispatch-courier" className="grid gap-2 py-3 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <Link
                              to={`/ops/couriers/${encodeURIComponent(c.user_id)}`}
                              className="block truncate font-medium hover:underline"
                            >
                              {c.courier_name || <span className="text-text-muted">Name not provided</span>}
                            </Link>
                            <div className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-text-muted">
                              <span>{c.employee_code}</span>
                              {c.current_zone_id && <span>{zoneName.get(c.current_zone_id) ?? c.current_zone_id}</span>}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <Badge variant={SHIFT_VARIANT[c.status] ?? 'neutral'}>{SHIFT_LABEL[c.status] ?? c.status}</Badge>
                            <span className="font-mono text-xs tabular-nums">
                              {known ? count : '—'} / {c.max_capacity} {full ? '(Full)' : ''}
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle" aria-hidden="true">
                          <div
                            className={cn(
                              'h-full w-full origin-left rounded-full transition-transform duration-200',
                              full ? 'bg-status-error-ink' : nearFull ? 'bg-status-warning-ink' : 'bg-primary',
                            )}
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <FieldHint>Assigned and in-progress parcels are tracked in Active deliveries below</FieldHint>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Active Deliveries */}
      {!blocked && (
        <Card role="region" aria-labelledby="dispatch-active-title" className="rounded-xl border-border">
          <CardHeader className="space-y-3">
            <div>
              <CardTitle id="dispatch-active-title">Active deliveries</CardTitle>
              <CardDescription data-testid="dispatch-active-summary">
                {board
                  ? `${assigned.length} ${assigned.length === 1 ? 'parcel' : 'parcels'} currently assigned or in transit. Unassign or reassign before pickup`
                  : 'Assigned and in-transit deliveries'}
              </CardDescription>
            </div>
            {assigned.length > 0 && (
              <div className="relative max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.5} />
                <Input
                  value={activeSearch}
                  onChange={(e) => setActiveSearch(e.target.value)}
                  placeholder="Search active deliveries by tracking # or courier"
                  className="pl-9 pr-9 h-9 text-sm"
                />
                {activeSearch && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setActiveSearch('')}
                    className="absolute right-1 top-1/2 size-7 -translate-y-1/2 rounded-full"
                    aria-label="Clear active search"
                  >
                    <X className="size-3.5" strokeWidth={1.5} />
                  </Button>
                )}
              </div>
            )}
          </CardHeader>

          <CardContent>
            {board && filteredActive.length === 0 ? (
              <div data-testid="dispatch-active-empty" className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-10 text-center">
                <EmptyStateVector variant="no-parcels" />
                <CardTitle>{assigned.length === 0 ? 'No active deliveries' : 'No matching active deliveries'}</CardTitle>
                <CardDescription>
                  Assigned parcels appear here so you can track progress, unassign, or reassign before pickup
                </CardDescription>
              </div>
            ) : (
              <div className="max-h-96 overflow-auto">
                <Table aria-label="Active deliveries" data-testid="dispatch-active-table" className="min-w-max">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Parcel</TableHead>
                      <TableHead>Deliver to</TableHead>
                      <TableHead>Courier</TableHead>
                      <TableHead>Assigned</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {initialLoading || !board
                      ? [0, 1].map((i) => (
                          <TableRow key={i} aria-hidden="true">
                            <TableCell><Skeleton className="h-4 w-32" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                            <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                            <TableCell><Skeleton className="ml-auto h-8 w-32" /></TableCell>
                          </TableRow>
                        ))
                      : filteredActive.map((p) => {
                          const canModify = p.status === 'ASSIGNED';
                          const courierText = p.courier_name || p.employee_code || p.courier_id;
                          return (
                            <TableRow key={p.id} data-testid="dispatch-active-row">
                              <TableCell>
                                <div className="font-mono tabular-nums">{p.tracking_number}</div>
                                <Badge variant={canModify ? 'active' : 'neutral'} className="mt-1">
                                  {statusLabel(p.status)}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div>{p.recipient_city || <span className="text-text-muted">Not recorded</span>}</div>
                                <div className="font-mono text-xs tabular-nums text-text-muted">{p.weight_kg} kg</div>
                              </TableCell>
                              <TableCell>
                                <div className="font-medium">{courierText}</div>
                                {p.employee_code && p.courier_name && (
                                  <div className="font-mono text-xs text-text-muted">{p.employee_code}</div>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap font-mono tabular-nums">
                                {p.assigned_at ? waitedFor(p.assigned_at, now) : '—'}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  {canModify && (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="min-h-10 sm:min-h-8"
                                        onClick={() => setReassigning(p)}
                                        data-testid="dispatch-reassign-btn"
                                      >
                                        Reassign
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="min-h-10 sm:min-h-8"
                                        onClick={() => setUnassigning(p)}
                                        data-testid="dispatch-unassign-btn"
                                      >
                                        Unassign
                                      </Button>
                                    </>
                                  )}
                                  <Button asChild size="sm" variant="ghost" className="min-h-10 sm:min-h-8">
                                    <Link to={`/ops/tracking?tracking=${encodeURIComponent(p.tracking_number)}`}>Track</Link>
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
          </CardContent>
        </Card>
      )}

      {/* Floating Batch Assign Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed inset-x-0 bottom-6 z-30 px-4 pointer-events-none">
          <div className="mx-auto max-w-xl pointer-events-auto rounded-2xl border border-chrome-line bg-chrome text-chrome-foreground shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 tp-fade-up">
            <div className="flex items-center gap-2">
              <Badge variant="active" className="font-mono tabular-nums">{selectedIds.length}</Badge>
              <span className="text-sm font-medium">waiting selected</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full text-chrome-muted hover:bg-chrome-hover hover:text-chrome-foreground"
                onClick={() => setSelectedIds([])}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 rounded-full px-4 tp-press"
                onClick={() => {
                  setBatchError('');
                  setBatchCourierId(eligibleCouriers[0]?.user_id ?? '');
                  setBatchOpen(true);
                }}
              >
                <Users className="size-3.5" strokeWidth={1.5} />
                Assign selected ({selectedIds.length})
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Assign Dialog */}
      <Dialog open={batchOpen} onOpenChange={(o) => { if (!batchBusy) setBatchOpen(o); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign {selectedParcels.length} parcels</DialogTitle>
            <DialogDescription>
              Pick an on-shift courier with enough remaining capacity
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="batch-courier-select">Courier</Label>
              <Select value={batchCourierId} onValueChange={(v) => { setBatchCourierId(v); setBatchError(''); }}>
                <SelectTrigger id="batch-courier-select">
                  <SelectValue placeholder="Choose a courier" />
                </SelectTrigger>
                <SelectContent>
                  {eligibleCouriers.map((c) => {
                    const rem = Math.max(0, c.max_capacity - (c.active_count ?? 0));
                    return (
                      <SelectItem key={c.user_id} value={c.user_id}>
                        {c.courier_name || c.employee_code} ({rem} slots free)
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            {batchError && <Banner tone="err">{batchError}</Banner>}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={batchBusy} onClick={() => setBatchOpen(false)}>
              Cancel
            </Button>
            <Button disabled={batchBusy || !batchCourierId} onClick={() => void handleBatchSubmit()}>
              {batchBusy ? 'Assigning' : `Assign ${selectedParcels.length} parcels`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Auto-Balance Human-in-the-Loop Dialog */}
      <Dialog open={autoPlanOpen} onOpenChange={(o) => { if (!autoPlanBusy) setAutoPlanOpen(o); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Auto-balance waiting parcels</DialogTitle>
            <DialogDescription>
              Review this balanced distribution across on-shift couriers before confirming
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto divide-y divide-border-subtle rounded-xl border border-border">
            {autoPlan.map(({ parcel, courier }) => (
              <div key={parcel.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-medium tabular-nums text-text">{parcel.tracking_number}</p>
                  <p className="text-text-muted">{parcel.recipient_city || '—'}</p>
                </div>
                <Badge variant="neutral" className="shrink-0">
                  {courier.courier_name || courier.employee_code}
                </Badge>
              </div>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={autoPlanBusy} onClick={() => setAutoPlanOpen(false)}>
              Cancel
            </Button>
            <Button disabled={autoPlanBusy || autoPlan.length === 0} onClick={() => void handleConfirmAutoPlan()}>
              {autoPlanBusy ? 'Assigning' : `Confirm and assign (${autoPlan.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {assigning && board && (
        <AssignParcelModal
          token={token}
          parcel={assigning}
          couriers={couriers}
          stillWaiting={parcels.some((p) => p.id === assigning.id)}
          onClose={closeAssign}
          onDone={(message) => {
            setAssigning(null);
            onNotice(message);
            void load(zoneRef.current);
          }}
          onStale={() => void load(zoneRef.current)}
        />
      )}
      {reassigning && board && (
        <AssignParcelModal
          token={token}
          mode="reassign"
          currentCourierId={reassigning.courier_id}
          parcel={{
            id: reassigning.id,
            tracking_number: reassigning.tracking_number,
            weight_kg: reassigning.weight_kg,
            recipient_city: reassigning.recipient_city,
            status: reassigning.status,
            created_at: reassigning.assigned_at,
          }}
          couriers={couriers}
          stillWaiting={assigned.some((p) => p.id === reassigning.id && p.status === 'ASSIGNED')}
          onClose={() => {
            setReassigning(null);
            void load(zoneRef.current);
          }}
          onDone={(message) => {
            setReassigning(null);
            onNotice(message);
            void load(zoneRef.current);
          }}
          onStale={() => void load(zoneRef.current)}
        />
      )}
      {unassigning && (
        <UnassignParcelModal
          token={token}
          parcelId={unassigning.id}
          trackingNumber={unassigning.tracking_number}
          courierLabel={unassigning.courier_name || unassigning.employee_code}
          onClose={() => setUnassigning(null)}
          onDone={(message) => {
            setUnassigning(null);
            onNotice(message);
            void load(zoneRef.current);
          }}
        />
      )}
    </>
  );
};
