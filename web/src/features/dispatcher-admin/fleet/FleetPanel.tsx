import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, RefreshCw, Search, X } from 'lucide-react';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { ApiError } from '../api';
import { Banner, FieldHint } from '../admin-console/ui';
import { AddCourierModal } from './AddCourierModal';
import { listCouriers, listZoneOptions, overrideCourierShift, type CourierLoad, type ZoneOption } from './fleetApi';

// Fleet: couriers with their shift and workload (dispatch API.md section 2), and adding a courier
// (section 1). Shift is shown, not edited: the shift endpoint changes the caller's own shift, so
// staff cannot switch another courier's shift from here.

const ANY = 'ANY';

const SHIFT_LABEL: Record<string, string> = {
  ON_SHIFT: 'On shift',
  OFF_SHIFT: 'Off shift',
  ON_BREAK: 'On break',
  SUSPENDED: 'Suspended',
};

function titleCase(value: string): string {
  if (!value) return 'Not provided';
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

interface FleetPanelProps {
  token: string | null;
  /** ADMIN can pick the new courier from a list of accounts; DISPATCHER enters an account id. */
  canListUsers: boolean;
  onNotice: (message: string) => void;
}

export const FleetPanel: React.FC<FleetPanelProps> = ({ token, canListUsers, onNotice }) => {
  const [couriers, setCouriers] = useState<CourierLoad[]>([]);
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [zoneFilter, setZoneFilter] = useState(ANY);
  const [shiftFilter, setShiftFilter] = useState(ANY);
  const [search, setSearch] = useState('');
  const [shiftingId, setShiftingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [adding, setAdding] = useState(false);
  // Every courier, ignoring the zone filter, so the add dialog hides accounts that already have a profile.
  const [everyId, setEveryId] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listCouriers(token, zoneFilter === ANY ? undefined : zoneFilter);
      setCouriers(list);
      if (zoneFilter === ANY) setEveryId(new Set(list.map((c) => c.user_id)));
      else setEveryId((prev) => new Set([...prev, ...list.map((c) => c.user_id)]));
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load the fleet. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, zoneFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    // Zone names are a convenience: if this fails the screen shows zone ids instead.
    listZoneOptions()
      .then(setZones)
      .catch(() => setZones([]));
  }, []);

  const zoneName = useMemo(() => new Map(zones.map((z) => [z.id, z.name])), [zones]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return couriers.filter((c) => {
      if (shiftFilter !== ANY && c.status !== shiftFilter) return false;
      if (!q) return true;
      return `${c.courier_name} ${c.employee_code}`.toLowerCase().includes(q);
    });
  }, [couriers, shiftFilter, search]);
  const filtered = zoneFilter !== ANY || shiftFilter !== ANY || search.trim() !== '';
  const showEmpty = !loading && !error && shown.length === 0;

  const onShiftCount = useMemo(() => couriers.filter((c) => c.status === 'ON_SHIFT').length, [couriers]);
  const onBreakCount = useMemo(() => couriers.filter((c) => c.status === 'ON_BREAK').length, [couriers]);
  const freeSlots = useMemo(
    () =>
      couriers
        .filter((c) => c.status === 'ON_SHIFT')
        .reduce((sum, c) => sum + Math.max(0, c.max_capacity - (c.active_count ?? 0)), 0),
    [couriers],
  );

  const reset = () => {
    setZoneFilter(ANY);
    setShiftFilter(ANY);
    setSearch('');
  };

  const handleShiftChange = async (c: CourierLoad, target: 'ON_SHIFT' | 'OFF_SHIFT' | 'ON_BREAK') => {
    if (c.status === target) return;
    setShiftingId(c.user_id);
    try {
      await overrideCourierShift(token, c.user_id, target);
      onNotice(`Updated ${c.courier_name || c.employee_code} to ${SHIFT_LABEL[target] ?? target}`);
      void load();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't update courier shift"));
    } finally {
      setShiftingId(null);
    }
  };

  // A courier may be in a zone that is now disabled, which the public list leaves out.
  const zoneChoices = useMemo(() => {
    const known = new Set(zones.map((z) => z.id));
    const extra = couriers.map((c) => c.current_zone_id).filter((id) => id && !known.has(id));
    return [...zones.map((z) => ({ id: z.id, label: z.name })), ...[...new Set(extra)].map((id) => ({ id, label: id }))];
  }, [zones, couriers]);

  return (
    <>
      <section aria-label="Fleet summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="rounded-xl border-border bg-surface">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-text-muted">Total couriers</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-text">{couriers.length}</p>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-border bg-surface">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-text-muted">On shift</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-status-success-ink">{onShiftCount}</p>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-border bg-surface">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-text-muted">On break</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-status-warning-ink">{onBreakCount}</p>
          </CardContent>
        </Card>
        <Card className="rounded-xl border-border bg-surface">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-text-muted">Free capacity</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-text">{freeSlots} slots</p>
          </CardContent>
        </Card>
      </section>

      <Card role="region" aria-labelledby="fleet-title" className="rounded-xl border-border">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="grid gap-1.5">
            <CardTitle id="fleet-title">Couriers</CardTitle>
            <CardDescription>Each courier&apos;s shift, zone and how many parcels they carry against their capacity.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" onClick={() => void load()} disabled={loading} aria-label="Refresh fleet" title="Refresh fleet" data-testid="fleet-refresh-btn">
              <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
            </Button>
            <Button type="button" onClick={() => setAdding(true)} data-testid="fleet-add-btn">
              <Plus aria-hidden="true" /> Add courier
            </Button>
          </div>
        </CardHeader>

        <CardContent className="grid gap-4">
          <div role="group" aria-label="Fleet filters" data-testid="fleet-filters" className="grid gap-4 rounded-xl border border-border bg-surface-subtle p-4 sm:grid-cols-4 sm:items-end">
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-search">Search courier</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.5} />
                <Input
                  id="fleet-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or code"
                  className="bg-surface pl-9 pr-8"
                />
                {search && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setSearch('')}
                    className="absolute right-1 top-1/2 size-7 -translate-y-1/2 rounded-full"
                    aria-label="Clear courier search"
                  >
                    <X className="size-3.5" strokeWidth={1.5} />
                  </Button>
                )}
              </div>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-filter-zone">Zone</Label>
              <Select value={zoneFilter} onValueChange={setZoneFilter}>
                <SelectTrigger id="fleet-filter-zone" data-testid="fleet-filter-zone">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>All zones</SelectItem>
                  {zoneChoices.map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="fleet-filter-shift">Shift</Label>
              <Select value={shiftFilter} onValueChange={setShiftFilter}>
                <SelectTrigger id="fleet-filter-shift" data-testid="fleet-filter-shift">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any shift</SelectItem>
                  {Object.entries(SHIFT_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Button type="button" variant="outline" onClick={reset} disabled={!filtered} data-testid="fleet-reset-btn">
                Reset filters
              </Button>
            </div>
          </div>

          <p className="sr-only" role="status">
            {loading ? 'Loading the fleet…' : `${shown.length} couriers`}
          </p>

          {error && (
            <Banner
              tone="err"
              testId="fleet-error"
              reference={error.correlationId}
              action={
                <div>
                  <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                    Retry
                  </Button>
                </div>
              }
            >
              {error.status === 403 ? 'Your account is not allowed to view the fleet.' : error.message || "Couldn't load the fleet. Try again."}
            </Banner>
          )}

          {showEmpty ? (
            <div data-testid="fleet-empty" className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-10 text-center">
              <EmptyStateVector variant={filtered ? 'no-route-match' : 'no-parcels'} />
              <CardTitle>{filtered ? 'No couriers match your filters' : 'No couriers yet'}</CardTitle>
              <CardDescription>
                {filtered ? 'Try another zone or shift.' : 'Add a courier to start assigning parcels. A courier needs an account with the Courier role.'}
              </CardDescription>
              {filtered ? (
                <Button type="button" variant="outline" className="tp-press mt-2" onClick={reset} data-testid="fleet-empty-reset-btn">
                  Reset filters
                </Button>
              ) : (
                <Button type="button" className="tp-press mt-2" onClick={() => setAdding(true)} data-testid="fleet-empty-add-btn">
                  <Plus aria-hidden="true" /> Add courier
                </Button>
              )}
            </div>
          ) : (
            !error && (
              <div className="max-h-96 overflow-auto">
              <Table aria-label="Couriers" data-testid="fleet-table" className="min-w-max">
                <TableHeader>
                  <TableRow>
                    <TableHead>Courier</TableHead>
                    <TableHead>Shift</TableHead>
                    <TableHead>Zone</TableHead>
                    <TableHead>Vehicle</TableHead>
                    <TableHead className="text-right">Parcels / capacity</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && couriers.length === 0
                    ? [0, 1, 2, 3].map((i) => (
                        <TableRow key={i} aria-hidden="true">
                          <TableCell>
                            <Skeleton className="h-4 w-40" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-5 w-20" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-28" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-20" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="ml-auto h-4 w-16" />
                          </TableCell>
                        </TableRow>
                      ))
                    : shown.map((c) => {
                        const known = c.active_count !== null;
                        const full = known && c.max_capacity > 0 && (c.active_count ?? 0) >= c.max_capacity;
                        return (
                          <TableRow key={c.user_id} data-testid="fleet-row">
                            <TableCell>
                              <div className="font-medium">{c.courier_name || <span className="text-text-muted">Name not provided</span>}</div>
                              <div className="font-mono text-xs text-text-muted">{c.employee_code}</div>
                            </TableCell>
                            <TableCell>
                              {c.status === 'SUSPENDED' ? (
                                <Badge variant="error">Suspended</Badge>
                              ) : (
                                <NativeSelect
                                  aria-label={`Shift status for ${c.courier_name || c.employee_code}`}
                                  value={c.status}
                                  disabled={shiftingId === c.user_id}
                                  onChange={(e) =>
                                    void handleShiftChange(
                                      c,
                                      e.target.value as 'ON_SHIFT' | 'OFF_SHIFT' | 'ON_BREAK',
                                    )
                                  }
                                  className="h-8 min-h-0 w-auto text-xs font-medium"
                                >
                                  <option value="ON_SHIFT">On shift</option>
                                  <option value="ON_BREAK">On break</option>
                                  <option value="OFF_SHIFT">Off shift</option>
                                </NativeSelect>
                              )}
                            </TableCell>
                            <TableCell>
                              <div>{zoneName.get(c.current_zone_id) ?? c.current_zone_id}</div>
                              {zoneName.has(c.current_zone_id) && <div className="font-mono text-xs text-text-muted">{c.current_zone_id}</div>}
                            </TableCell>
                            <TableCell>{titleCase(c.vehicle_type)}</TableCell>
                            <TableCell className="text-right">
                              <span className="font-mono tabular-nums" title={known ? undefined : 'The API does not send the current workload yet'}>
                                {known ? c.active_count : '—'} / {c.max_capacity}
                              </span>
                              {full && (
                                <Badge variant="warning" className="ml-2">
                                  Full
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button asChild size="sm" variant="outline" className="min-h-10 sm:min-h-8" data-testid="fleet-view-packages-btn">
                                <Link to={`/ops/couriers/${encodeURIComponent(c.user_id)}`}>Packages</Link>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                </TableBody>
              </Table>
              </div>
            )
          )}

          {!error && !loading && couriers.length > 0 && (
            <div className="grid gap-1">
              <p className="text-sm text-text-muted tabular-nums" data-testid="fleet-summary">
                {filtered ? `${shown.length} of ${couriers.length} couriers` : `${couriers.length} ${couriers.length === 1 ? 'courier' : 'couriers'}`}
              </p>
              <FieldHint>Change a courier&apos;s shift above if they need to be put on shift or on break from the hub</FieldHint>
            </div>
          )}
        </CardContent>
      </Card>

      {adding && (
        <AddCourierModal
          token={token}
          canListUsers={canListUsers}
          zones={zones}
          existingIds={everyId}
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            onNotice(message);
            void load();
          }}
        />
      )}
    </>
  );
};
