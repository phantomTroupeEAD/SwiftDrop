import { useMemo } from 'react';
import {
  CheckSquare,
  Package,
  QrCode,
  Search,
  Sparkles,
  Square,
  Truck,
  X,
} from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { formatZoneName } from '@/features/customer-merchant/portal/api';
import type { CourierTask } from './courierApi';
import {
  type CourierSortOption,
  type CourierStatusFilter,
  useCourierStore,
} from './courierStore';
import { StopCard } from './StopCard';

interface StopsTabProps {
  tasks: CourierTask[];
  loading: boolean;
  shiftStatus: string;
  onStartShift: () => void;
  shiftPending: boolean;
  selectedIds: string[];
  onToggleSelect: (parcelId: string) => void;
  onSelectAllAssigned: (ids: string[]) => void;
  onClearSelection: () => void;
  onStartRun: (parcelId: string) => void;
  onOpenProof: (task: CourierTask) => void;
  onOpenFailure: (task: CourierTask) => void;
  onOpenHistory: (task: CourierTask) => void;
  onOpenScanner: () => void;
  pendingParcelId: string | null;
}

const STATUS_PILLS: { id: CourierStatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'out_for_delivery', label: 'Out for delivery' },
  { id: 'assigned', label: 'Ready' },
  { id: 'failed', label: 'Retry' },
];

function getPriorityRank(status: string): number {
  if (status === 'OUT_FOR_DELIVERY') return 0;
  if (status === 'ATTEMPT_FAILED') return 1;
  if (status === 'ASSIGNED') return 2;
  return 3;
}

function matchesStatusFilter(status: string, filter: CourierStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'out_for_delivery') return status === 'OUT_FOR_DELIVERY';
  if (filter === 'assigned') return status === 'ASSIGNED';
  if (filter === 'failed') return status === 'ATTEMPT_FAILED';
  return true;
}

function parseAssignedTime(iso?: string): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

export function StopsTab({
  tasks,
  loading,
  shiftStatus,
  onStartShift,
  shiftPending,
  selectedIds,
  onToggleSelect,
  onSelectAllAssigned,
  onClearSelection,
  onStartRun,
  onOpenProof,
  onOpenFailure,
  onOpenHistory,
  onOpenScanner,
  pendingParcelId,
}: StopsTabProps) {
  const {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    zoneFilter,
    setZoneFilter,
    sortBy,
    setSortBy,
    sunlightMode,
    onboardingDismissed,
    dismissOnboarding,
  } = useCourierStore();

  const counts = useMemo(() => {
    const map: Record<CourierStatusFilter, number> = {
      all: tasks.length,
      out_for_delivery: 0,
      assigned: 0,
      failed: 0,
    };
    for (const t of tasks) {
      if (t.current_status === 'OUT_FOR_DELIVERY') map.out_for_delivery++;
      else if (t.current_status === 'ASSIGNED') map.assigned++;
      else if (t.current_status === 'ATTEMPT_FAILED') map.failed++;
    }
    return map;
  }, [tasks]);

  const zones = useMemo(() => {
    const unique = new Set<string>();
    for (const t of tasks) {
      if (t.destination_zone) unique.add(t.destination_zone);
    }
    return Array.from(unique).sort();
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (!matchesStatusFilter(t.current_status, statusFilter)) return false;
      if (zoneFilter !== 'ALL' && (t.destination_zone ?? '') !== zoneFilter) return false;
      if (!q) return true;
      return (
        t.tracking_number.toLowerCase().includes(q) ||
        t.recipient_name.toLowerCase().includes(q) ||
        t.recipient_phone.toLowerCase().includes(q) ||
        t.delivery_street.toLowerCase().includes(q) ||
        t.delivery_city.toLowerCase().includes(q) ||
        (t.delivery_postal_code ?? '').toLowerCase().includes(q) ||
        formatZoneName(t.destination_zone ?? '').toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = getPriorityRank(a.current_status) - getPriorityRank(b.current_status);
        if (diff !== 0) return diff;
        return parseAssignedTime(a.assigned_at) - parseAssignedTime(b.assigned_at);
      }
      if (sortBy === 'zone') {
        const z = (a.destination_zone ?? '').localeCompare(b.destination_zone ?? '');
        if (z !== 0) return z;
        return getPriorityRank(a.current_status) - getPriorityRank(b.current_status);
      }
      if (sortBy === 'pin') {
        const pa = a.delivery_postal_code ?? '999999';
        const pb = b.delivery_postal_code ?? '999999';
        return pa.localeCompare(pb);
      }
      return parseAssignedTime(a.assigned_at) - parseAssignedTime(b.assigned_at);
    });
    return sorted;
  }, [tasks, searchQuery, statusFilter, zoneFilter, sortBy]);

  const assignedIds = useMemo(
    () => filteredTasks.filter((t) => t.current_status === 'ASSIGNED').map((t) => t.parcel_id),
    [filteredTasks]
  );

  const allAssignedSelected =
    assignedIds.length > 0 && assignedIds.every((id) => selectedIds.includes(id));

  const focusedParcelId = useMemo(() => {
    const firstActive = filteredTasks.find((t) => t.current_status === 'OUT_FOR_DELIVERY');
    if (firstActive) return firstActive.parcel_id;
    const firstRetry = filteredTasks.find((t) => t.current_status === 'ATTEMPT_FAILED');
    if (firstRetry) return firstRetry.parcel_id;
    return filteredTasks[0]?.parcel_id ?? null;
  }, [filteredTasks]);

  const isOnShift = shiftStatus === 'ON_SHIFT' || shiftStatus === 'ON_DUTY';

  return (
    <div className="space-y-5 tp-fade-up">
      {/* Focal Moment: Transit Precision Dark Telemetry Route Strip */}
      <section className="relative overflow-hidden rounded-2xl border border-chrome-line bg-chrome p-5 text-chrome-foreground">
        {/* Subtle animated vector route line */}
        <svg
          className="pointer-events-none absolute right-0 top-0 h-full w-48 opacity-20"
          viewBox="0 0 200 120"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M10 100 C 60 95, 80 25, 140 30 S 180 75, 195 15"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="6 6"
            className="tp-route-dash text-primary"
          />
          <circle cx="140" cy="30" r="4" className="fill-primary" />
        </svg>

        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-chrome-muted">
              <span className="relative flex size-2" aria-hidden="true">
                {isOnShift && (
                  <span className="tp-radar-ring absolute inline-flex h-full w-full rounded-full bg-status-success-ink opacity-75" />
                )}
                <span
                  className={`relative inline-flex size-2 rounded-full ${
                    isOnShift ? 'bg-status-success-ink' : 'bg-chrome-muted'
                  }`}
                />
              </span>
              <span>{isOnShift ? 'Active route manifest' : 'Off shift'}</span>
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-chrome-foreground">
              {tasks.length === 0
                ? 'No stops assigned'
                : `${tasks.length} ${tasks.length === 1 ? 'stop' : 'stops'} remaining`}
            </h1>
          </div>

          {!isOnShift ? (
            <Button
              type="button"
              onClick={onStartShift}
              disabled={shiftPending}
              className="min-h-12 px-5 rounded-xl font-semibold shrink-0 tp-press"
            >
              {shiftPending ? 'Starting…' : 'Start shift'}
            </Button>
          ) : (
            <div className="grid grid-cols-3 gap-4 sm:gap-6">
              <div>
                <p className="text-xs text-chrome-muted">En route</p>
                <p className="font-mono text-xl font-semibold tabular-nums text-chrome-foreground">
                  {counts.out_for_delivery}
                </p>
              </div>
              <div>
                <p className="text-xs text-chrome-muted">Ready</p>
                <p className="font-mono text-xl font-semibold tabular-nums text-chrome-foreground">
                  {counts.assigned}
                </p>
              </div>
              <div>
                <p className="text-xs text-chrome-muted">Retry</p>
                <p className="font-mono text-xl font-semibold tabular-nums text-primary">
                  {counts.failed}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Dismissible First-Day Guide (calm, single hairline card) */}
      {!onboardingDismissed && (
        <div className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary shrink-0" strokeWidth={1.75} />
              <p className="text-sm font-semibold text-text">Quick 3-step delivery guide</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={dismissOnboarding}
              className="h-8 px-2.5 text-xs text-text-muted hover:text-text"
            >
              Dismiss
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-text-muted">
            <p className="rounded-lg bg-surface-subtle p-2.5">
              <strong className="text-text">1. Start delivery</strong> when leaving the hub with an
              assigned parcel.
            </p>
            <p className="rounded-lg bg-surface-subtle p-2.5">
              <strong className="text-text">2. Call or navigate</strong> in one tap straight from
              the stop card.
            </p>
            <p className="rounded-lg bg-surface-subtle p-2.5">
              <strong className="text-text">3. Capture proof</strong> with photo or signature, even
              when offline.
            </p>
          </div>
        </div>
      )}

      {/* Minimal Search + Scan Bar */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex flex-1 items-center rounded-xl border border-border bg-surface px-3 focus-within:border-border-strong">
            <Search
              className="size-4 text-text-subtle shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tracking, recipient, address, or phone…"
              className="min-h-12 border-0 bg-transparent px-2.5 text-sm shadow-none tp-input-bare"
              aria-label="Search stops"
            />
            {searchQuery && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setSearchQuery('')}
                className="size-8 rounded-full text-text-subtle hover:text-text"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onOpenScanner}
            className="min-h-12 px-3.5 rounded-xl border-border bg-surface hover:bg-surface-subtle shrink-0 font-medium gap-2 tp-press"
            aria-label="Scan waybill QR"
          >
            <QrCode className="size-4 text-primary" strokeWidth={1.75} />
            <span className="hidden sm:inline">Scan QR</span>
          </Button>
        </div>

        {/* Quiet Filter + Sort Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {STATUS_PILLS.map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <Button
                  key={pill.id}
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`h-9 rounded-full px-3 text-xs font-medium shrink-0 gap-1.5 tp-press ${
                    active
                      ? 'bg-text text-surface hover:bg-text/90 hover:text-surface'
                      : 'text-text-muted hover:bg-surface-subtle hover:text-text'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      active ? 'opacity-80' : 'text-text-subtle'
                    }`}
                  >
                    {counts[pill.id]}
                  </span>
                </Button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {assignedIds.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (allAssignedSelected) {
                    onClearSelection();
                  } else {
                    onSelectAllAssigned(assignedIds);
                  }
                }}
                className="h-9 rounded-lg px-2.5 text-xs font-medium text-text-muted hover:bg-surface-subtle hover:text-text gap-1.5"
              >
                {allAssignedSelected ? (
                  <CheckSquare className="size-3.5 text-primary" />
                ) : (
                  <Square className="size-3.5" />
                )}
                <span>
                  {allAssignedSelected
                    ? 'Clear'
                    : `Select assigned (${assignedIds.length})`}
                </span>
              </Button>
            )}

            <NativeSelect
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CourierSortOption)}
              aria-label="Sort stops"
              className="h-9 rounded-lg border-border bg-surface text-xs font-medium text-text w-auto"
            >
              <option value="priority">Priority</option>
              <option value="zone">Zone</option>
              <option value="pin">Postal code</option>
              <option value="oldest">Oldest</option>
            </NativeSelect>
          </div>
        </div>

        {/* Zone filter chips (only shown when stops span multiple zones) */}
        {zones.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setZoneFilter('ALL')}
              className={`h-8 rounded-lg px-2.5 text-xs font-medium shrink-0 ${
                zoneFilter === 'ALL'
                  ? 'bg-surface-active text-text'
                  : 'text-text-subtle hover:bg-surface-subtle hover:text-text'
              }`}
            >
              All zones
            </Button>
            {zones.map((z) => (
              <Button
                key={z}
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setZoneFilter(z)}
                className={`h-8 rounded-lg px-2.5 text-xs font-medium shrink-0 ${
                  zoneFilter === z
                    ? 'bg-surface-active text-text'
                    : 'text-text-subtle hover:bg-surface-subtle hover:text-text'
                }`}
              >
                {formatZoneName(z)}
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* Loading / Empty / Stop List */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="rounded-xl border-border">
              <CardContent className="p-5 space-y-3 animate-pulse">
                <div className="h-4 w-32 rounded bg-surface-subtle" />
                <div className="h-5 w-48 rounded bg-surface-subtle" />
                <div className="h-4 w-64 rounded bg-surface-subtle" />
                <div className="h-12 w-full rounded-lg bg-surface-subtle" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <Card className="rounded-xl border-border">
          <CardContent className="p-10 text-center space-y-3">
            <div className="size-12 rounded-2xl bg-surface-subtle mx-auto flex items-center justify-center text-text-subtle">
              {tasks.length === 0 ? (
                <Truck className="size-5" strokeWidth={1.5} />
              ) : (
                <Package className="size-5" strokeWidth={1.5} />
              )}
            </div>
            <div className="space-y-1">
              <p className="font-display text-base font-semibold text-text">
                {tasks.length === 0
                  ? 'All clear — no stops assigned'
                  : 'No stops match this filter'}
              </p>
              <p className="text-sm text-text-muted max-w-sm mx-auto">
                {tasks.length === 0
                  ? isOnShift
                    ? 'You are on shift. New parcels assigned by dispatch will appear here automatically.'
                    : 'Start your shift above so dispatchers can route parcels to you.'
                  : 'Try clearing your search or switching back to All.'}
              </p>
            </div>
            {tasks.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setZoneFilter('ALL');
                }}
                className="min-h-11 px-4 rounded-lg tp-press"
              >
                Reset filters
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {filteredTasks.map((task) => (
            <StopCard
              key={task.parcel_id}
              task={task}
              isFocused={task.parcel_id === focusedParcelId}
              isSelected={selectedIds.includes(task.parcel_id)}
              onToggleSelect={() => onToggleSelect(task.parcel_id)}
              onStartRun={() => onStartRun(task.parcel_id)}
              onOpenProof={() => onOpenProof(task)}
              onOpenFailure={() => onOpenFailure(task)}
              onOpenHistory={() => onOpenHistory(task)}
              pending={pendingParcelId === task.parcel_id}
              sunlightMode={sunlightMode}
            />
          ))}
        </div>
      )}
    </div>
  );
}
