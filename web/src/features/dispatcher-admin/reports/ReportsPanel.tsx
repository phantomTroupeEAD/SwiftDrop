import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { ApiError } from '../api';
import { Banner, Busy, FieldError, FieldHint } from '../admin-console/ui';
import { colomboDate, getDeliveryReport, type DeliveryReport } from './reportsApi';

// Delivery report for ADMIN and DISPATCHER. Read only. The numbers come from the server as they
// are; the screen only formats them. The server limits the period (92 days by default) and says
// so in its 422 message, which is shown beside the date fields.

const DEFAULT_DAYS = 7;
// The server's 422 only says "Some fields are not valid", so the screen explains the likely cause.
const REFUSED_PERIOD = 'The server refused this period. Choose real dates, and keep the period within 92 days unless an admin raised the limit.';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

interface Range {
  from: string;
  to: string;
}

function defaultRange(): Range {
  return { from: colomboDate(DEFAULT_DAYS - 1), to: colomboDate(0) };
}

function checkRange(r: Range): string | null {
  if (!DATE_PATTERN.test(r.from) || !DATE_PATTERN.test(r.to)) return 'Choose both a start and an end date.';
  if (r.from > r.to) return 'The end date must not be before the start date.';
  return null;
}

function percent(rate: number | null): string {
  return rate === null ? 'No attempts' : `${(rate * 100).toFixed(1)}%`;
}

function prettyDay(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="grid gap-1 rounded-md border border-border bg-surface-subtle p-4">
      <span className="text-xs text-text-muted">{label}</span>
      <span className="font-mono text-2xl font-bold tabular-nums" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

interface ReportsPanelProps {
  token: string | null;
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({ token }) => {
  const [draft, setDraft] = useState<Range>(defaultRange);
  const [applied, setApplied] = useState<Range>(draft);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [report, setReport] = useState<DeliveryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await getDeliveryReport(token, applied.from, applied.to));
    } catch (err) {
      setReport(null);
      setError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't load the report. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, applied]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = (next: Range) => {
    const problem = checkRange(next);
    setRangeError(problem);
    if (problem) return;
    setDraft(next);
    // A new object each time, so Show report reloads even when the dates did not change.
    setApplied({ ...next });
  };

  const preset = (days: number) => run({ from: colomboDate(days - 1), to: colomboDate(0) });

  // A refused period (422) belongs beside the dates, not in a general error banner.
  const refused = error?.status === 422 ? error : null;
  const failed = error && !refused ? error : null;
  const isStandIn = report?.source.toLowerCase().startsWith('stand-in') ?? false;

  return (
    <Card role="region" aria-labelledby="reports-title">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="grid gap-1.5">
          <CardTitle id="reports-title">Deliveries per day</CardTitle>
          <CardDescription>Delivered, failed and returned parcels for a period. Days are Sri Lanka days and both ends are included.</CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh report"
          title="Refresh report"
          data-testid="reports-refresh-btn"
        >
          <RefreshCw className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
        </Button>
      </CardHeader>

      <CardContent className="grid gap-4">
        <form
          role="search"
          aria-label="Report period"
          data-testid="reports-range-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            run(draft);
          }}
          className="grid gap-4 rounded-md border border-border bg-surface-subtle p-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-1.5">
              <Label htmlFor="reports-from">From (Sri Lanka date)</Label>
              <Input
                id="reports-from"
                data-testid="reports-from"
                type="date"
                className="font-mono tabular-nums"
                value={draft.from}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, from: e.target.value }));
                  setRangeError(null);
                }}
              />
            </div>
            <div className="grid content-start gap-1.5">
              <Label htmlFor="reports-to">To (Sri Lanka date)</Label>
              <Input
                id="reports-to"
                data-testid="reports-to"
                type="date"
                className="font-mono tabular-nums"
                value={draft.to}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, to: e.target.value }));
                  setRangeError(null);
                }}
                aria-invalid={Boolean(rangeError || refused)}
                aria-describedby={rangeError || refused ? 'reports-range-error' : 'reports-range-hint'}
              />
              {rangeError || refused ? (
                <FieldError id="reports-range-error">{rangeError ?? REFUSED_PERIOD}</FieldError>
              ) : (
                <FieldHint id="reports-range-hint">A period is limited to 92 days unless an admin changes the setting.</FieldHint>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={loading} data-testid="reports-apply-btn">
              {loading ? <Busy label="Loading..." /> : 'Show report'}
            </Button>
            <Button type="button" variant="outline" onClick={() => preset(7)} disabled={loading} data-testid="reports-last-7-btn">
              Last 7 days
            </Button>
            <Button type="button" variant="outline" onClick={() => preset(14)} disabled={loading}>
              Last 14 days
            </Button>
            <Button type="button" variant="outline" onClick={() => preset(30)} disabled={loading} data-testid="reports-last-30-btn">
              Last 30 days
            </Button>
            {report && report.days.length > 0 && (
              <Button
                type="button"
                variant="outline"
                className="ml-auto gap-1.5"
                onClick={() => {
                  const lines = [
                    'date,delivered,failed,returned',
                    ...report.days.map((d) => `${d.date},${d.delivered},${d.failed},${d.returned}`),
                  ];
                  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `swiftdrop-report-${report.from}-to-${report.to}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                Export CSV
              </Button>
            )}
          </div>
        </form>

        <p className="sr-only" role="status">
          {loading ? 'Loading the report…' : report ? `Report for ${report.from} to ${report.to} loaded` : ''}
        </p>

        {failed && (
          <Banner
            tone="err"
            testId="reports-error"
            reference={failed.correlationId}
            action={
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  Retry
                </Button>
              </div>
            }
          >
            {failed.status === 403 ? 'Your account is not allowed to view reports.' : failed.message || "Couldn't load the report. Try again."}
          </Banner>
        )}

        {isStandIn && report && (
          <Banner tone="attn" testId="reports-source-note">
            Delivery figures are not available yet. This report will fill in automatically once delivery tracking is connected.
          </Banner>
        )}

        {loading && !report ? (
          <div className="grid gap-4" aria-hidden="true">
            <div className="grid gap-4 sm:grid-cols-3">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
            <Skeleton className="h-40" />
          </div>
        ) : (
          report && (
            <>
              <div className="grid gap-4 sm:grid-cols-3" data-testid="reports-totals">
                <Stat label="Delivered" value={String(report.delivered)} testId="reports-total-delivered" />
                <Stat label="Failed" value={String(report.failed)} testId="reports-total-failed" />
                <Stat label="Success rate" value={percent(report.success_rate)} testId="reports-success-rate" />
              </div>

              {report.days.length === 0 ? (
                <div
                  data-testid="reports-empty"
                  className="flex flex-col items-center gap-2 rounded-md border border-border bg-surface-subtle px-4 py-10 text-center"
                >
                  <EmptyStateVector variant="no-parcels" />
                  <CardTitle>No deliveries in this period</CardTitle>
                  <CardDescription>Nothing was delivered, failed or returned between {report.from} and {report.to}. Try a wider period.</CardDescription>
                </div>
              ) : (
                <>
                  <div className="grid gap-3 rounded-md border border-border bg-surface-subtle p-4" role="region" aria-label="Daily delivery breakdown chart">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-text">Daily volume</span>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2.5 rounded-xs bg-primary" aria-hidden="true" />
                          Delivered
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2.5 rounded-full border border-status-warning-border bg-status-warning-ink" aria-hidden="true" />
                          Failed
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2.5 rotate-45 bg-status-error-ink" aria-hidden="true" />
                          Returned
                        </span>
                      </div>
                    </div>
                    {(() => {
                      const maxTotal = Math.max(1, ...report.days.map((d) => d.delivered + d.failed + d.returned));
                      return (
                        <div className="grid gap-2">
                          {report.days.map((d) => {
                            const total = d.delivered + d.failed + d.returned;
                            const delW = Math.round((d.delivered / maxTotal) * 100);
                            const failW = Math.round((d.failed / maxTotal) * 100);
                            const retW = Math.round((d.returned / maxTotal) * 100);
                            return (
                              <div key={d.date} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-3">
                                <span className="truncate font-mono text-xs tabular-nums text-text-muted">
                                  {d.date}
                                </span>
                                <div className="flex h-3 w-full overflow-hidden rounded-sm bg-surface" title={`${prettyDay(d.date)}: ${d.delivered} delivered, ${d.failed} failed, ${d.returned} returned`}>
                                  {d.delivered > 0 && <div className="h-full bg-primary" style={{ width: `${delW}%` }} />}
                                  {d.failed > 0 && <div className="h-full bg-status-warning-ink" style={{ width: `${failW}%` }} />}
                                  {d.returned > 0 && <div className="h-full bg-status-error-ink" style={{ width: `${retW}%` }} />}
                                </div>
                                <span className="text-right font-mono text-xs tabular-nums text-text">{total}</span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  <Table aria-label="Deliveries per day" data-testid="reports-table" className="min-w-max">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Day</TableHead>
                      <TableHead className="text-right">Delivered</TableHead>
                      <TableHead className="text-right">Failed</TableHead>
                      <TableHead className="text-right">Returned</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.days.map((d) => (
                      <TableRow key={d.date}>
                        <TableCell className="whitespace-nowrap font-mono tabular-nums">{prettyDay(d.date)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{d.delivered}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{d.failed}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{d.returned}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </>
              )}

              <p className="text-xs text-text-muted" data-testid="reports-period">
                Period {report.from} to {report.to}.
              </p>
            </>
          )
        )}
      </CardContent>
    </Card>
  );
};
