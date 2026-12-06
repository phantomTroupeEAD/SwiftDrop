import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, History, MapPin, PackageX, Receipt, RefreshCw, Store, Truck, Users } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { listAuditPage, listUsers } from './consoleApi';
import { formatWhen } from './ui';
import { humanizeAction } from './AuditLogPanel';
import { getBoard } from '../dispatch/dispatchApi';
import { listMerchants } from '../merchants/merchantsApi';
import { listRules } from '../pricing/pricingApi';
import { listZones } from '../zones/zonesApi';

interface AdminOverviewPanelProps {
  token: string | null;
}

export const AdminOverviewPanel: React.FC<AdminOverviewPanelProps> = ({ token }) => {
  const queryClient = useQueryClient();
  const overviewQuery = useQuery({
    queryKey: ['admin-overview', token],
    enabled: Boolean(token),
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const [pendingMerchants, zonesPage, activeRules, usersPage, auditPage, board] = await Promise.all([
        // Same keys/freshness as the OpsLayout sidebar badges, so these reuse its request instead of repeating it.
        queryClient.fetchQuery({ queryKey: ['merchants-pending', token], staleTime: 30_000, queryFn: () => listMerchants(token, 'PENDING', 1, 5) }),
        listZones(token, 1, 100),
        listRules(token, 1, 1, { active: 'true' }),
        listUsers(token, undefined, 1, 0),
        listAuditPage(token, 1, 6, {}),
        queryClient.fetchQuery({ queryKey: ['dispatch-board', token], staleTime: 30_000, queryFn: () => getBoard(token) }),
      ]);
      const activeZones = zonesPage.zones.filter((z) => z.enabled).length;
      const waitingParcels = board.parcels.filter((p) => p.status === 'BOOKED' || p.status === 'PICKUP_SCHEDULED').length;
      const failedParcels = board.parcels.filter((p) => p.status === 'ATTEMPT_FAILED').length;
      return {
        pendingCount: pendingMerchants.meta.total_items,
        pendingList: pendingMerchants.rows,
        activeZones,
        totalZones: zonesPage.meta.total_items,
        activeRulesCount: activeRules.meta.total_items,
        usersCount: usersPage.total,
        recentAudit: auditPage.rows,
        waitingParcels,
        failedParcels,
      };
    },
  });

  const data = overviewQuery.data;
  const loading = overviewQuery.isLoading;

  const kpis = [
    {
      label: 'Pending merchants',
      value: data?.pendingCount ?? 0,
      hint: data && data.pendingCount > 0 ? 'Waiting for review' : 'Queue clear',
      to: '/ops/merchants?status=PENDING',
      icon: Store,
      highlight: Boolean(data && data.pendingCount > 0),
    },
    {
      label: 'Active zones',
      value: data ? `${data.activeZones} / ${data.totalZones}` : '0',
      hint: 'Enabled delivery areas',
      to: '/ops/zones',
      icon: MapPin,
      highlight: false,
    },
    {
      label: 'Pricing rules',
      value: data?.activeRulesCount ?? 0,
      hint: 'Active zone tariffs',
      to: '/ops/pricing',
      icon: Receipt,
      highlight: false,
    },
    {
      label: 'Accounts',
      value: data?.usersCount ?? 0,
      hint: 'Staff, merchants & customers',
      to: '/ops/users',
      icon: Users,
      highlight: false,
    },
  ];

  return (
    <div className="grid min-w-0 gap-6" data-testid="admin-overview-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-text-muted">Live platform summary across approvals, network setup, and recent changes</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void overviewQuery.refetch()}
          disabled={overviewQuery.isFetching}
          className="gap-1.5"
        >
          <RefreshCw className={overviewQuery.isFetching ? 'size-3.5 animate-spin' : 'size-3.5'} strokeWidth={1.5} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {/* 4-tile clickable KPI strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Link key={kpi.label} to={kpi.to} className="group block focus:outline-none">
            <Card className="h-full transition-colors group-hover:border-primary">
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="grid gap-1">
                  <span className="text-xs font-medium text-text-muted">{kpi.label}</span>
                  {loading ? (
                    <Skeleton className="h-7 w-16" />
                  ) : (
                    <span className="font-mono text-2xl font-semibold tabular-nums text-text">{kpi.value}</span>
                  )}
                  <span className={kpi.highlight ? 'text-xs font-medium text-status-warning-ink' : 'text-xs text-text-subtle'}>
                    {kpi.hint}
                  </span>
                </div>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-subtle text-text-muted group-hover:text-primary">
                  <kpi.icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
                </span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* 2-column main grid */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        {/* Needs attention */}
        <Card className="min-w-0">
          <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
            <div className="grid gap-1">
              <CardTitle>Needs attention</CardTitle>
              <CardDescription>Merchant applications and live delivery exceptions</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/ops/merchants?status=PENDING">
                All merchants <ArrowRight className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <Link
                to="/ops/dispatch"
                className="flex items-center justify-between rounded-md border border-border bg-surface-subtle px-3.5 py-2.5 transition-colors hover:border-primary"
              >
                <span className="flex items-center gap-2 text-xs font-medium text-text">
                  <Truck className="size-4 text-text-muted" strokeWidth={1.5} aria-hidden="true" />
                  Waiting dispatch
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-text">
                  {loading ? '—' : data?.waitingParcels ?? 0}
                </span>
              </Link>
              <Link
                to="/ops/failed-deliveries"
                className="flex items-center justify-between rounded-md border border-border bg-surface-subtle px-3.5 py-2.5 transition-colors hover:border-primary"
              >
                <span className="flex items-center gap-2 text-xs font-medium text-text">
                  <PackageX className="size-4 text-text-muted" strokeWidth={1.5} aria-hidden="true" />
                  Failed deliveries
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-text">
                  {loading ? '—' : data?.failedParcels ?? 0}
                </span>
              </Link>
            </div>

            {loading ? (
              <div className="grid gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : !data || data.pendingList.length === 0 ? (
              <div className="rounded-md border border-border bg-surface-subtle px-4 py-6 text-center text-xs text-text-muted">
                No pending merchant applications
              </div>
            ) : (
              <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border">
                {data.pendingList.map((m) => (
                  <div key={m.merchant_id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text">{m.business_name}</p>
                      <p className="truncate text-xs text-text-muted">{m.contact_email}</p>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/ops/merchants/${encodeURIComponent(m.merchant_id)}`}>Review</Link>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent admin changes */}
        <Card className="min-w-0">
          <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
            <div className="grid gap-1">
              <CardTitle>Recent system changes</CardTitle>
              <CardDescription>Latest recorded entries from the audit log</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/ops/audit">
                View audit log <ArrowRight className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="grid gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : !data || data.recentAudit.length === 0 ? (
              <div className="rounded-md border border-border bg-surface-subtle px-4 py-6 text-center text-xs text-text-muted">
                No audit entries recorded
              </div>
            ) : (
              <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-md border border-border">
                {data.recentAudit.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <History className="size-4 shrink-0 text-text-muted" strokeWidth={1.5} aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text">{humanizeAction(row.action)}</p>
                        <p className="truncate font-mono text-xs text-text-muted">
                          {row.target_type} {row.target_id}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <Badge variant="neutral" showDot={false}>
                        {row.actor_role}
                      </Badge>
                      <span className="font-mono text-xs tabular-nums text-text-subtle">{formatWhen(row.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
