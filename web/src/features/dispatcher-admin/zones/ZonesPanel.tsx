import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, History, MapPin, Plus, RefreshCw, Search } from 'lucide-react';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { ApiError, listZones, lookupZoneByPostalCode } from './zonesApi';
import type { PageMeta, Zone } from './types';
import { ZoneFormModal } from './ZoneFormModal';
import { ZoneStatusModal } from './ZoneStatusModal';
import { downloadCsv } from '../admin-console/csvExport';
import { Banner } from '../admin-console/ui';

// F-10 Delivery zone management (Member 7, Doc 2). Shown as a section of the admin console.

const PER_PAGE_CHOICES = ['10', '20', '50', '100'];
const MAX_PREFIX_CHIPS = 3;

type FormState = { mode: 'create' } | { mode: 'edit'; zone: Zone } | null;

interface ZonesPanelProps {
  token: string | null;
  /** Tells the console to show a success message. */
  onNotice: (message: string) => void;
  /** Tells the console that zone data changed, so its summary numbers can refresh. */
  onChanged: () => void;
}

export const ZonesPanel: React.FC<ZonesPanelProps> = ({ token, onNotice, onChanged }) => {
  const [zones, setZones] = useState<Zone[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ENABLED' | 'DISABLED'>('ALL');
  const [postalInput, setPostalInput] = useState('');
  const [postalChecking, setPostalChecking] = useState(false);
  const [postalResult, setPostalResult] = useState<
    | { kind: 'found'; code: string; name: string; zoneCode: string }
    | { kind: 'none'; code: string }
    | { kind: 'error'; message: string }
    | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [form, setForm] = useState<FormState>(null);
  const [statusZone, setStatusZone] = useState<Zone | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await listZones(token, page, perPage);
      setZones(res.zones);
      setMeta(res.meta);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load zones. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, page, perPage]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaved = (_zone: Zone, message: string) => {
    setForm(null);
    setStatusZone(null);
    onNotice(message);
    onChanged();
    void load();
  };

  const handleStale = () => {
    setForm(null);
    setStatusZone(null);
    void load();
  };

  const visibleZones = useMemo(() => {
    const q = query.trim().toLowerCase();
    return zones.filter((z) => {
      if (statusFilter === 'ENABLED' && !z.enabled) return false;
      if (statusFilter === 'DISABLED' && z.enabled) return false;
      if (!q) return true;
      return (
        z.name.toLowerCase().includes(q) ||
        z.code.toLowerCase().includes(q) ||
        z.id.toLowerCase().includes(q) ||
        z.postal_prefixes.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [zones, query, statusFilter]);

  const activeCount = useMemo(() => zones.filter((z) => z.enabled).length, [zones]);
  const disabledCount = useMemo(() => zones.filter((z) => !z.enabled).length, [zones]);
  const prefixCount = useMemo(() => zones.reduce((acc, z) => acc + z.postal_prefixes.length, 0), [zones]);
  const filtered = query.trim() !== '' || statusFilter !== 'ALL';

  const checkPostalCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = postalInput.trim();
    if (!/^\d{5}$/.test(cleaned)) {
      setPostalResult({ kind: 'error', message: 'Enter a 5-digit postal code (e.g. 00150).' });
      return;
    }
    setPostalChecking(true);
    setPostalResult(null);
    try {
      const hit = await lookupZoneByPostalCode(cleaned);
      if (hit) {
        setPostalResult({ kind: 'found', code: cleaned, name: hit.name, zoneCode: hit.code });
      } else {
        setPostalResult({ kind: 'none', code: cleaned });
      }
    } catch (err) {
      setPostalResult({
        kind: 'error',
        message: err instanceof ApiError ? err.message : "Couldn't check that postal code.",
      });
    } finally {
      setPostalChecking(false);
    }
  };

  const totalPages = Math.max(meta?.total_pages ?? 1, 1);
  const first = meta && zones.length > 0 ? (meta.page - 1) * meta.per_page + 1 : 0;
  const last = first > 0 ? first + zones.length - 1 : 0;
  const showEmpty = !loading && !loadError && visibleZones.length === 0;

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            { key: 'ALL', label: 'All zones', value: meta?.total_items ?? zones.length },
            { key: 'ENABLED', label: 'Active on page', value: activeCount },
            { key: 'DISABLED', label: 'Disabled on page', value: disabledCount },
          ] as const
        ).map((tile) => {
          const active = statusFilter === tile.key;
          return (
            <Button
              key={tile.key}
              type="button"
              variant="outline"
              onClick={() => setStatusFilter(tile.key)}
              className={`h-auto flex-col items-start justify-start rounded-lg p-4 text-left font-normal shadow-none transition-colors ${
                active ? 'border-primary bg-surface ring-1 ring-primary' : 'border-border bg-surface hover:bg-surface-subtle'
              }`}
            >
              <div className="text-xs font-medium text-text-muted">{tile.label}</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">{tile.value}</div>
            </Button>
          );
        })}
        <div className="rounded-lg border border-border bg-surface p-4">
          <div className="text-xs font-medium text-text-muted">Postal prefixes</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">{prefixCount}</div>
        </div>
      </div>

      <Card aria-labelledby="zones-title" role="region">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="grid gap-1.5">
            <CardTitle id="zones-title">Delivery zones</CardTitle>
            <CardDescription>
              Manage service areas, postal code prefixes, and active status
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {visibleZones.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  downloadCsv(
                    'swiftdrop-zones.csv',
                    ['ID', 'Code', 'Name', 'Status', 'Postal prefixes', 'Version'],
                    visibleZones.map((z) => [
                      z.id,
                      z.code,
                      z.name,
                      z.enabled ? 'Enabled' : 'Disabled',
                      z.postal_prefixes.join(' '),
                      z.version,
                    ]),
                  )
                }
              >
                <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden sm:inline">Export CSV</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Refresh zones"
              title="Refresh zones"
            >
              <RefreshCw size={15} strokeWidth={1.5} className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
            </Button>
            <Button type="button" onClick={() => setForm({ mode: 'create' })} data-testid="admin-zone-new-btn">
              <Plus size={15} strokeWidth={1.5} aria-hidden="true" /> New zone
            </Button>
          </div>
        </CardHeader>

        <CardContent className="grid gap-4">
          <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
            <div className="grid gap-1.5 lg:col-span-5">
              <Label htmlFor="zones-search">Filter loaded zones</Label>
              <div className="relative">
                <Search size={15} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true" />
                <Input
                  id="zones-search"
                  type="search"
                  className="pl-9"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Zone name, code, or postal prefix"
                />
              </div>
            </div>
            <div className="grid gap-1.5 lg:col-span-2">
              <Label htmlFor="zones-status-filter">Status</Label>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'ALL' | 'ENABLED' | 'DISABLED')}>
                <SelectTrigger id="zones-status-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All</SelectItem>
                  <SelectItem value="ENABLED">Enabled</SelectItem>
                  <SelectItem value="DISABLED">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <form onSubmit={checkPostalCode} className="grid gap-1.5 lg:col-span-5">
              <Label htmlFor="zones-postal-check">Test 5-digit postal code coverage</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="zones-postal-check"
                  value={postalInput}
                  onChange={(e) => setPostalInput(e.target.value)}
                  placeholder="e.g. 00150"
                  maxLength={5}
                  className="font-mono tabular-nums"
                />
                <Button type="submit" variant="outline" disabled={postalChecking} className="shrink-0 gap-1.5">
                  <MapPin size={14} strokeWidth={1.5} aria-hidden="true" />
                  {postalChecking ? 'Checking…' : 'Check'}
                </Button>
              </div>
            </form>
          </div>

          {postalResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-subtle px-3.5 py-2 text-xs">
              {postalResult.kind === 'found' ? (
                <span className="text-text">
                  Postal code <strong className="font-mono tabular-nums">{postalResult.code}</strong> is covered by{' '}
                  <strong>{postalResult.name}</strong>{' '}
                  <span className="font-mono text-text-muted">({postalResult.zoneCode})</span>
                </span>
              ) : postalResult.kind === 'none' ? (
                <span className="text-status-warning-ink">
                  Postal code <strong className="font-mono tabular-nums">{postalResult.code}</strong> is not covered by any active zone
                </span>
              ) : (
                <span className="text-status-error-ink">{postalResult.message}</span>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={() => setPostalResult(null)}>
                Dismiss
              </Button>
            </div>
          )}
        <p className="sr-only" role="status">
          {loading ? 'Loading zones…' : ''}
        </p>

        {loadError && (
          <Banner
            tone="err"
            reference={loadError.correlationId}
            action={
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  Retry
                </Button>
              </div>
            }
          >
            {loadError.status === 403 ? 'Your account is not allowed to manage zones.' : loadError.message || "Couldn't load zones. Try again."}
          </Banner>
        )}

        {showEmpty ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-10 text-center">
            <EmptyStateVector variant={filtered ? 'no-route-match' : 'no-parcels'} />
            <CardTitle>{filtered ? 'No zones match your filters' : 'No delivery zones yet'}</CardTitle>
            <CardDescription>
              {filtered ? 'Try another search or status.' : 'Create the first zone and add the postal code prefixes it covers.'}
            </CardDescription>
            {filtered ? (
              <Button
                type="button"
                variant="outline"
                className="tp-press mt-2"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('ALL');
                }}
              >
                Reset filters
              </Button>
            ) : (
              <Button type="button" className="tp-press mt-2" onClick={() => setForm({ mode: 'create' })}>
                <Plus size={15} strokeWidth={1.5} aria-hidden="true" /> Create a zone
              </Button>
            )}
          </div>
        ) : (
          <Table aria-label="Delivery zones" data-testid="admin-zones-table" className="min-w-max">
            <TableHeader>
              <TableRow>
                <TableHead>Zone</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Postal prefixes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && zones.length === 0
                ? [0, 1, 2, 3, 4].map((i) => (
                    <TableRow key={i} aria-hidden="true">
                      <TableCell>
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="mt-2 h-3 w-24" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-4 w-14" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-32" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-20" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="ml-auto h-8 w-28" />
                      </TableCell>
                    </TableRow>
                  ))
                : visibleZones.map((z) => (
                    <TableRow key={z.id}>
                      <TableCell>
                        <div className="font-medium">{z.name}</div>
                        <div className="font-mono text-xs text-text-muted">{z.id}</div>
                        {z.description && <div className="mt-0.5 max-w-xs text-xs text-text-muted">{z.description}</div>}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">{z.code}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          {z.postal_prefixes.slice(0, MAX_PREFIX_CHIPS).map((p) => (
                            <Badge key={p} variant="outline" className="font-mono tabular-nums">
                              {p}
                            </Badge>
                          ))}
                          {z.postal_prefixes.length > MAX_PREFIX_CHIPS && (
                            <span className="text-xs text-text-muted" title={z.postal_prefixes.join(', ')}>
                              +{z.postal_prefixes.length - MAX_PREFIX_CHIPS} more
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs tabular-nums text-text-muted">
                          {z.postal_prefixes.length} {z.postal_prefixes.length === 1 ? 'prefix' : 'prefixes'}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={z.enabled ? 'success' : 'neutral'}>{z.enabled ? 'Enabled' : 'Disabled'}</Badge>
                        <div className="mt-1 font-mono text-xs tabular-nums text-text-muted">version {z.version}</div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button asChild variant="ghost" size="sm" className="touch:min-h-[44px]" title="View audit history">
                            <Link to={`/ops/audit?target_type=ZONE&target_id=${encodeURIComponent(z.id)}`}>
                              <History size={14} strokeWidth={1.5} aria-hidden="true" />
                            </Link>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="touch:min-h-[44px]"
                            onClick={() => setForm({ mode: 'edit', zone: z })}
                            aria-label={`Edit zone ${z.name}`}
                            data-testid="admin-zone-edit-btn"
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant={z.enabled ? 'destructive' : 'secondary'}
                            size="sm"
                            className="touch:min-h-[44px]"
                            onClick={() => setStatusZone(z)}
                            aria-label={`${z.enabled ? 'Disable' : 'Enable'} zone ${z.name}`}
                            data-testid="admin-zone-status-btn"
                          >
                            {z.enabled ? 'Disable' : 'Enable'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
        )}

        {meta && !loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-text-muted">
            <span className="tabular-nums">
              {meta.total_items === 0
                ? 'No zones'
                : `Showing ${first}–${last} of ${meta.total_items} ${meta.total_items === 1 ? 'zone' : 'zones'} (Page ${meta.page} of ${totalPages})`}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Label htmlFor="zones-per-page" className="text-xs">
                  Rows per page
                </Label>
                <Select
                  value={String(perPage)}
                  onValueChange={(v) => {
                    setPerPage(Number(v));
                    setPage(1);
                  }}
                >
                  <SelectTrigger id="zones-per-page" className="w-24">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PER_PAGE_CHOICES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="touch:min-h-[44px]"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={loading || page <= 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" /> Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="touch:min-h-[44px]"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={loading || page >= totalPages}
                  aria-label="Next page"
                >
                  Next <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      {form && (
        <ZoneFormModal
          mode={form.mode}
          zone={form.mode === 'edit' ? form.zone : undefined}
          token={token}
          onClose={() => setForm(null)}
          onSaved={handleSaved}
          onStale={handleStale}
        />
      )}
      {statusZone && (
        <ZoneStatusModal zone={statusZone} token={token} onClose={() => setStatusZone(null)} onSaved={handleSaved} onStale={handleStale} />
      )}
    </Card>
    </div>
  );
};
