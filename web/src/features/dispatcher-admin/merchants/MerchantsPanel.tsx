import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { ApiError } from '../api';
import type { PageMeta } from '../admin-console/consoleApi';
import { downloadCsv } from '../admin-console/csvExport';
import { Banner, formatWhen } from '../admin-console/ui';
import { MerchantStatusBadge, statusLabel } from './MerchantStatusBadge';
import { MERCHANT_STATUSES, listMerchants, type Merchant } from './merchantsApi';

// Merchant list for admins: every merchant account with its status, newest first, filtered by
// status and paged on the server (page, per_page). Read only.

const ANY = 'ANY';
const PER_PAGE_CHOICES = ['10', '20', '50', '100'];
const DEFAULT_PER_PAGE = 20;

interface MerchantsPanelProps {
  token: string | null;
  /** Opens one merchant (the page /ops/merchants/:id). */
  onOpen: (id: string) => void;
}

export const MerchantsPanel: React.FC<MerchantsPanelProps> = ({ token, onOpen }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = searchParams.get('status');
  const validInitial = initialStatus && MERCHANT_STATUSES.includes(initialStatus as (typeof MERCHANT_STATUSES)[number]) ? initialStatus : ANY;

  const [rows, setRows] = useState<Merchant[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [counts, setCounts] = useState<{ total: number; pending: number; approved: number; suspended: number } | null>(null);
  const [status, setStatus] = useState(validInitial);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  // Status counts only change when data changes, not when the page or filter does, so they are
  // fetched once per token and on an explicit refresh instead of on every page change.
  const countsFor = useRef<string | null | undefined>(undefined);

  const load = useCallback(async (refreshCounts = false) => {
    setLoading(true);
    setError(null);
    try {
      const needCounts = refreshCounts || countsFor.current !== token;
      const [res, allRes, pendingRes, approvedRes, suspendedRes] = await Promise.all([
        listMerchants(token, status === ANY ? '' : status, page, perPage),
        needCounts ? listMerchants(token, '', 1, 1) : null,
        needCounts ? listMerchants(token, 'PENDING', 1, 1) : null,
        needCounts ? listMerchants(token, 'APPROVED', 1, 1) : null,
        needCounts ? listMerchants(token, 'SUSPENDED', 1, 1) : null,
      ]);
      setRows(res.rows);
      setMeta(res.meta);
      if (allRes && pendingRes && approvedRes && suspendedRes) {
        countsFor.current = token;
        setCounts({
          total: allRes.meta.total_items,
          pending: pendingRes.meta.total_items,
          approved: approvedRes.meta.total_items,
          suspended: suspendedRes.meta.total_items,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load merchants. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, status, page, perPage]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = (next: string) => {
    setStatus(next);
    setPage(1);
    const params = new URLSearchParams(searchParams);
    if (next === ANY) params.delete('status');
    else params.set('status', next);
    setSearchParams(params, { replace: true });
  };

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (m) =>
        m.business_name.toLowerCase().includes(q) ||
        m.contact_email.toLowerCase().includes(q) ||
        m.contact_phone.toLowerCase().includes(q) ||
        (m.address?.city ?? '').toLowerCase().includes(q) ||
        m.merchant_id.toLowerCase().includes(q),
    );
  }, [rows, query]);

  const filtered = status !== ANY || query.trim() !== '';
  const totalPages = Math.max(meta?.total_pages ?? 1, 1);
  const showEmpty = !loading && !error && visibleRows.length === 0;
  const first = meta && rows.length > 0 ? (meta.page - 1) * meta.per_page + 1 : 0;
  const last = first > 0 ? first + rows.length - 1 : 0;

  const kpiTiles = [
    { key: 'PENDING', label: 'Pending review', value: counts?.pending ?? 0, highlight: Boolean(counts && counts.pending > 0) },
    { key: 'APPROVED', label: 'Approved', value: counts?.approved ?? 0, highlight: false },
    { key: 'SUSPENDED', label: 'Suspended', value: counts?.suspended ?? 0, highlight: false },
    { key: ANY, label: 'All merchants', value: counts?.total ?? 0, highlight: false },
  ];

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiTiles.map((tile) => {
          const active = status === tile.key;
          return (
            <Button
              key={tile.key}
              type="button"
              variant="outline"
              onClick={() => changeStatus(tile.key)}
              className={`h-auto flex-col items-start justify-start rounded-lg p-4 text-left font-normal shadow-none transition-colors ${
                active ? 'border-primary bg-surface ring-1 ring-primary' : 'border-border bg-surface hover:bg-surface-subtle'
              }`}
            >
              <div className="text-xs font-medium text-text-muted">{tile.label}</div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">
                {counts ? tile.value : '—'}
              </div>
              {tile.highlight && (
                <div className="mt-0.5 text-xs font-medium text-status-warning-ink">Needs review</div>
              )}
            </Button>
          );
        })}
      </div>

      <Card role="region" aria-labelledby="merchants-title">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="grid gap-1.5">
            <CardTitle id="merchants-title">Merchant accounts</CardTitle>
            <CardDescription>Merchant applications, newest first</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {visibleRows.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  downloadCsv(
                    'swiftdrop-merchants.csv',
                    ['Merchant ID', 'Business', 'Email', 'Phone', 'City', 'Status', 'Applied'],
                    visibleRows.map((m) => [
                      m.merchant_id,
                      m.business_name,
                      m.contact_email,
                      m.contact_phone,
                      m.address?.city ?? '',
                      m.status,
                      m.created_at,
                    ]),
                  )
                }
              >
                <Download size={14} strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden sm:inline">Export CSV</span>
              </Button>
            )}
            <Button type="button" variant="outline" size="icon" onClick={() => void load(true)} disabled={loading} aria-label="Refresh merchants" title="Refresh merchants" data-testid="merchants-refresh-btn">
              <RefreshCw size={15} strokeWidth={1.5} className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="grid gap-4">
          <div role="group" aria-label="Merchant filters" data-testid="merchants-filters" className="grid gap-3 sm:grid-cols-4 sm:items-end">
            <div className="grid content-start gap-1.5 sm:col-span-2">
              <Label htmlFor="merchants-search">Filter loaded merchants</Label>
              <div className="relative">
                <Search size={15} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" aria-hidden="true" />
                <Input
                  id="merchants-search"
                  type="search"
                  className="pl-9"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Business name, email, phone, or city"
                />
              </div>
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="merchants-status">Status</Label>
              <Select value={status} onValueChange={changeStatus}>
                <SelectTrigger id="merchants-status" data-testid="merchants-filter-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any status</SelectItem>
                  {MERCHANT_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {statusLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setQuery('');
                  changeStatus(ANY);
                }}
                disabled={!filtered}
                data-testid="merchants-reset-btn"
              >
                Reset filters
              </Button>
            </div>
          </div>

          <p className="sr-only" role="status">
            {loading ? 'Loading merchants…' : meta ? `${meta.total_items} merchants` : ''}
          </p>

          {error && (
            <Banner
              tone="err"
              testId="merchants-error"
              reference={error.correlationId}
              action={
                <div>
                  <Button type="button" variant="outline" size="sm" onClick={() => void load(true)}>
                    Retry
                  </Button>
                </div>
              }
            >
              {error.status === 403 ? 'Your account is not allowed to view merchants.' : error.message || "Couldn't load merchants. Try again."}
            </Banner>
          )}

          {showEmpty ? (
            <div data-testid="merchants-empty" className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-10 text-center">
              <EmptyStateVector variant={filtered ? 'no-route-match' : 'no-parcels'} />
              <CardTitle>{filtered ? 'No merchants match your filters' : 'No merchants yet'}</CardTitle>
              <CardDescription>{filtered ? 'Try another status.' : 'Merchant applications appear here after a customer applies.'}</CardDescription>
              {filtered && (
                <Button
                  type="button"
                  variant="outline"
                  className="tp-press mt-2"
                  onClick={() => {
                    setQuery('');
                    changeStatus(ANY);
                  }}
                  data-testid="merchants-empty-reset-btn"
                >
                  Reset filters
                </Button>
              )}
            </div>
          ) : (
            !error && (
              <Table aria-label="Merchants" data-testid="merchants-table" className="min-w-max">
                <TableHeader>
                  <TableRow>
                    <TableHead>Business</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>City</TableHead>
                    <TableHead>Applied</TableHead>
                    <TableHead className="text-right">Review</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && rows.length === 0
                    ? [0, 1, 2, 3, 4].map((i) => (
                        <TableRow key={i} aria-hidden="true">
                          <TableCell>
                            <Skeleton className="h-4 w-44" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-5 w-24" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-28" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-20" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="h-4 w-32" />
                          </TableCell>
                          <TableCell>
                            <Skeleton className="ml-auto h-8 w-16" />
                          </TableCell>
                        </TableRow>
                      ))
                    : visibleRows.map((m) => (
                        <TableRow key={m.merchant_id} data-testid="merchants-row">
                          <TableCell>
                            <div className="font-medium">{m.business_name}</div>
                            <div className="text-xs text-text-muted">{m.contact_email}</div>
                          </TableCell>
                          <TableCell>
                            <MerchantStatusBadge status={m.status} />
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-mono tabular-nums">{m.contact_phone}</TableCell>
                          <TableCell>{m.address?.city || <span className="text-text-muted">Not provided</span>}</TableCell>
                          <TableCell className="whitespace-nowrap font-mono tabular-nums">{formatWhen(m.created_at)}</TableCell>
                          <TableCell className="text-right">
                            <Button type="button" variant="outline" size="sm" className="touch:min-h-[44px]" onClick={() => onOpen(m.merchant_id)} aria-label={`Open ${m.business_name}`} data-testid="merchants-view-btn">
                              Open
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                </TableBody>
              </Table>
            )
          )}

          {meta && !error && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-text-muted">
              <span className="tabular-nums" data-testid="merchants-summary">
                {meta.total_items === 0
                  ? filtered
                    ? 'No matching merchants'
                    : 'No merchants'
                  : `Showing ${first}–${last} of ${meta.total_items} ${filtered ? 'matching ' : ''}${meta.total_items === 1 ? 'merchant' : 'merchants'} (Page ${meta.page} of ${totalPages})`}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Label htmlFor="merchants-per-page" className="text-xs">
                    Rows per page
                  </Label>
                  <Select
                    value={String(perPage)}
                    onValueChange={(v) => {
                      setPerPage(Number(v));
                      setPage(1);
                    }}
                  >
                    <SelectTrigger id="merchants-per-page" className="w-24" data-testid="merchants-per-page">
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
                  <Button type="button" variant="outline" size="sm" className="touch:min-h-[44px]" onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={loading || page <= 1} data-testid="merchants-prev-btn">
                    <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" /> Previous
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="touch:min-h-[44px]" onClick={() => setPage((p) => p + 1)} disabled={loading || page >= totalPages} data-testid="merchants-next-btn">
                    Next <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

    </div>
  );
};
