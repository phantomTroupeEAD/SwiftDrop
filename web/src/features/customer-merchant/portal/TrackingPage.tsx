import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Check, Copy, Download, MapPin, Package, Radio, Search } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { MilestoneRail } from '@/shared/components/ui/milestone-rail';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { apiBase, errorMessage, portalRequest, statusLabel } from './api';
import { PortalErrorMessage, PortalLayout, PortalStatus } from './PortalLayout';
import { AssistantChat } from './AssistantChat';
import {
  CourierDeliverySection,
  type CustomerParcelDetail,
  downloadParcelReceipt,
  ParcelAddressCard,
  ParcelFeeSection,
} from './ParcelDetailSections';

type Snapshot = {
  tracking_number: string;
  status: string;
  destination?: { city: string; postal_code?: string; zone_id?: string };
  milestones: Array<{ status: string; timestamp: string; actor_role?: string; reason_code?: string }>;
};

type ParcelListItem = {
  id?: string;
  parcel_id?: string;
  tracking_number: string;
  status: string;
  recipient_name?: string;
  dropoff_city?: string;
  dropoff?: { city?: string };
  created_at?: string;
};

function getLatestMilestone(milestones: Snapshot['milestones']) {
  if (milestones.length === 0) return undefined;
  return [...milestones].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
}

export function TrackingPage({ privateView = false }: { privateView?: boolean }) {
  const { user, accessToken } = useAuth();
  const portalRole = user?.role === 'CUSTOMER' ? 'customer' : user?.role === 'MERCHANT' ? 'merchant' : undefined;
  const token = privateView ? accessToken : undefined;
  const basePath = privateView ? '/portal/tracking' : '/track';
  const trackingNumber = (useParams().trackingNumber ?? '').trim().toUpperCase();
  const location = useLocation();
  const stateParcelId = (location.state as { parcelId?: string } | null)?.parcelId;
  const navigate = useNavigate();
  const [input, setInput] = useState(trackingNumber);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [detail, setDetail] = useState<CustomerParcelDetail>();
  const [recentParcels, setRecentParcels] = useState<ParcelListItem[]>([]);
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => setInput(trackingNumber), [trackingNumber]);

  useEffect(() => {
    setSnapshot(undefined);
    setDetail(undefined);
    setReceiptError('');
    setDegraded(false);
    setError('');
    if (!trackingNumber || (privateView && (!token || !portalRole))) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const path = `/tracking/${privateView ? '' : 'public/'}${encodeURIComponent(trackingNumber)}`;
    let stream: EventSource | undefined;
    let poll: number | undefined;
    let inFlight = false;
    let refreshQueued = false;
    setLoading(true);

    async function refresh() {
      if (inFlight) {
        refreshQueued = true;
        return false;
      }
      inFlight = true;
      try {
        const next = await portalRequest<Snapshot>(path, { token, signal: controller.signal });
        if (controller.signal.aborted) return false;
        if (!next?.tracking_number || typeof next.status !== 'string' || !Array.isArray(next.milestones)) {
          throw new Error('Unexpected tracking response');
        }
        setSnapshot(next);
        setError('');
        return true;
      } catch (cause) {
        if (!controller.signal.aborted) setError(errorMessage(cause));
        return false;
      } finally {
        inFlight = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          if (refreshQueued) {
            refreshQueued = false;
            void refresh();
          }
        }
      }
    }

    void refresh().then(found => {
      if (!found || controller.signal.aborted) return;
      const startPolling = () => {
        if (poll === undefined) poll = window.setInterval(() => void refresh(), 30_000);
      };
      if (privateView || typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
      stream = new EventSource(apiBase + path + '/stream');
      let failures = 0;
      const seen = new Set<string>();
      const refreshOnUpdate = (event: MessageEvent) => {
        if (event.lastEventId) {
          if (seen.has(event.lastEventId)) return;
          if (seen.size >= 256) seen.clear();
          seen.add(event.lastEventId);
        }
        void refresh();
      };
      stream.addEventListener('status_update', refreshOnUpdate);
      stream.addEventListener('tracking-update', refreshOnUpdate);
      stream.onopen = () => {
        failures = 0;
        setDegraded(false);
        window.clearInterval(poll);
        poll = undefined;
        void refresh();
      };
      stream.onerror = () => {
        if (++failures >= 3 || stream?.readyState === EventSource.CLOSED) {
          setDegraded(true);
          startPolling();
        }
      };
    });
    return () => {
      controller.abort();
      stream?.close();
      window.clearInterval(poll);
    };
  }, [trackingNumber, revision, privateView, token, portalRole]);

  useEffect(() => {
    if (!privateView || !token || !portalRole) return;
    const controller = new AbortController();
    const listPath = portalRole === 'merchant' ? '/merchant/orders' : '/parcels?page=1&page_size=50';
    const listRequest = portalRole === 'merchant'
      ? portalRequest<ParcelListItem[]>(listPath, { token, signal: controller.signal })
      : portalRequest<{ items: ParcelListItem[] } | ParcelListItem[]>(listPath, {
          token,
          signal: controller.signal,
          allowUnwrapped: true,
        }).then(data => (Array.isArray(data) ? data : data?.items ?? []));

    void listRequest
      .then(async items => {
        if (controller.signal.aborted || !Array.isArray(items)) return;
        setRecentParcels(items.slice(0, 6));
        if (!trackingNumber) return;
        const matched = items.find(item => item.tracking_number?.toUpperCase() === trackingNumber);
        const resolvedId = stateParcelId || matched?.parcel_id || matched?.id;
        if (!resolvedId) return;
        const full = await portalRequest<CustomerParcelDetail>(`/parcels/${encodeURIComponent(resolvedId)}`, {
          token,
          signal: controller.signal,
        });
        if (!controller.signal.aborted && full?.tracking_number?.toUpperCase() === trackingNumber) {
          setDetail(full);
        }
      })
      .catch(() => {
        // Private detail enrichment is best-effort; tracking snapshot remains authoritative.
      });

    return () => controller.abort();
  }, [privateView, token, portalRole, trackingNumber, stateParcelId, revision]);

  if (privateView && !portalRole) return <Navigate to="/dashboard" replace />;

  async function handleDownloadReceipt() {
    if (!detail || downloadingReceipt) return;
    setDownloadingReceipt(true);
    setReceiptError('');
    try {
      await downloadParcelReceipt(detail.id, detail.tracking_number, token ?? null);
    } catch (cause) {
      setReceiptError(errorMessage(cause));
    } finally {
      setDownloadingReceipt(false);
    }
  }

  function handleCopyTracking(num: string) {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(num).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <PortalLayout
      title={privateView ? 'My parcel tracking' : 'Track a parcel'}
      subtitle="Follow live route progress, hub scans, and delivery milestones in real time."
      profile={privateView ? (portalRole ?? 'public') : 'public'}
    >
      <div className="space-y-6">
        <form
          role="search"
          aria-label="Track a parcel"
          className="max-w-2xl rounded-full border border-border-strong bg-surface p-1.5 shadow-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 tp-fade-up"
          onSubmit={event => {
            event.preventDefault();
            const number = input.trim().toUpperCase();
            if (!number) return;
            if (number === trackingNumber) setRevision(current => current + 1);
            else navigate(`${basePath}/${encodeURIComponent(number)}`);
          }}
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
                aria-hidden="true"
              />
              <Input
                value={input}
                onChange={event => setInput(event.target.value)}
                required
                maxLength={60}
                aria-label="Tracking number"
                className="tp-input-bare h-11 border-0 bg-transparent pl-10 font-mono text-sm tabular-nums shadow-none"
                data-testid="tracking-search-input"
                placeholder="Enter tracking number (SD-YYYYMMDD-XXXXX)"
              />
            </div>
            <Button
              type="submit"
              size="lg"
              className="group h-11 shrink-0 gap-2 rounded-full px-5 tp-press"
              data-testid="tracking-search-btn"
              disabled={loading && input.trim().toUpperCase() === trackingNumber}
            >
              <span>{loading && input.trim().toUpperCase() === trackingNumber ? 'Looking up…' : 'Track parcel'}</span>
              <ArrowRight
                className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Button>
          </div>
        </form>

        {degraded && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-sm border border-status-warning-border bg-status-warning-bg px-3.5 py-2.5 text-sm text-status-warning-ink"
          >
            <Radio className="size-4 shrink-0" aria-hidden="true" />
            <span>Live updates degraded — polling</span>
          </div>
        )}

        {loading && (
          <Card className="border-border bg-surface" role="status" aria-label="Looking up your parcel">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-center justify-between gap-4">
                <Skeleton className="h-7 w-48" />
                <Skeleton className="h-6 w-28" />
              </div>
              <Skeleton className="h-44 w-full rounded-md" />
              <Skeleton className="h-24 w-full rounded-md" />
            </CardContent>
          </Card>
        )}

        <PortalErrorMessage message={error} />

        {!trackingNumber && !loading && !error && (
          privateView && recentParcels.length > 0 ? (
            <Card className="rounded-lg border-border bg-surface tp-fade-up">
              <CardHeader className="border-b border-border-subtle px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-text">Your recent parcels</h2>
                    <p className="text-xs text-text-muted">Select a parcel to inspect its full delivery journey, courier, and proof.</p>
                  </div>
                  <Package className="size-4 text-text-subtle" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 p-6 sm:grid-cols-2 lg:grid-cols-3">
                {recentParcels.map(item => {
                  const rowId = item.parcel_id || item.id;
                  const city = item.dropoff_city || item.dropoff?.city;
                  return (
                    <Link
                      key={item.tracking_number}
                      to={`${basePath}/${encodeURIComponent(item.tracking_number)}`}
                      state={rowId ? { parcelId: rowId } : undefined}
                      className="group flex flex-col justify-between gap-3 rounded-md border border-border bg-surface-subtle p-4 transition-colors hover:border-border-strong hover:bg-surface tp-card-interactive"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold tabular-nums text-text">
                          {item.tracking_number}
                        </span>
                        <PortalStatus status={item.status} />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-text-muted">
                        <span className="truncate">{[item.recipient_name, city].filter(Boolean).join(' · ') || 'View journey'}</span>
                        <ArrowRight className="size-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                      </div>
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-lg border-border bg-surface tp-fade-up">
              <CardContent className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <EmptyStateVector variant="no-route-match" />
                <h2 className="mt-4 font-display text-lg font-semibold text-text">Enter a tracking number</h2>
                <p className="mt-1 max-w-md text-sm text-text-muted">
                  Follow live route progress, hub scans, and delivery milestones in real time.
                </p>
              </CardContent>
            </Card>
          )
        )}

        {snapshot && snapshot.tracking_number === trackingNumber && (
          <div className="grid items-start gap-5 lg:grid-cols-12 tp-fade-up" aria-live="polite">
            <div className="space-y-5 lg:col-span-7">
              <Card className="rounded-lg border-border bg-surface">
                <CardHeader className="border-b border-border-subtle px-6 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <h2 className="font-mono text-xl font-semibold tracking-tight tabular-nums text-text">
                          {snapshot.tracking_number}
                        </h2>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 rounded-full text-text-muted hover:text-text"
                          aria-label="Copy tracking number"
                          onClick={() => handleCopyTracking(snapshot.tracking_number)}
                        >
                          {copied ? (
                            <Check className="size-4 text-status-success-ink" aria-hidden="true" />
                          ) : (
                            <Copy className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                      {privateView && detail && (
                        <p className="font-mono text-xs tabular-nums text-text-muted">
                          {detail.service_level || 'STANDARD'} · Attempts {detail.attempt_count}/{detail.max_attempts}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {privateView && detail && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 rounded-full px-3.5 text-xs tp-press"
                          disabled={downloadingReceipt}
                          onClick={() => void handleDownloadReceipt()}
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          {downloadingReceipt ? 'Downloading…' : 'Receipt PDF'}
                        </Button>
                      )}
                      {!privateView && !degraded && snapshot.status !== 'DELIVERED' && (
                        <Badge variant="neutral" className="gap-1.5 text-xs">
                          <span className="relative flex size-2">
                            <span className="tp-radar-ring absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                            <span className="relative inline-flex size-2 rounded-full bg-primary" />
                          </span>
                          Live
                        </Badge>
                      )}
                      <PortalStatus status={snapshot.status} testId="tracking-status-badge" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 p-6">
                  {(() => {
                    const latest = getLatestMilestone(snapshot.milestones);
                    return (
                      <dl className="grid gap-4 rounded-md border border-border bg-surface-subtle p-4 text-sm sm:grid-cols-3">
                        <div>
                          <dt className="text-xs font-medium text-text-muted">Current status</dt>
                          <dd className="mt-1 font-display text-base font-semibold text-text">
                            {statusLabel(snapshot.status)}
                          </dd>
                        </div>
                        {latest && (
                          <div>
                            <dt className="text-xs font-medium text-text-muted">Last updated</dt>
                            <dd className="mt-1 font-mono text-xs tabular-nums text-text">
                              {new Date(latest.timestamp).toLocaleString('en-LK')}
                            </dd>
                          </div>
                        )}
                        {snapshot.destination?.city && (
                          <div>
                            <dt className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                              <MapPin className="size-3.5" aria-hidden="true" />
                              Destination
                            </dt>
                            <dd className="mt-1 font-medium text-text">
                              {snapshot.destination.city}
                              {privateView && !detail && snapshot.destination.postal_code
                                ? ` · ${snapshot.destination.postal_code}`
                                : ''}
                            </dd>
                          </div>
                        )}
                        {privateView && !detail && snapshot.destination?.zone_id && (
                          <div>
                            <dt className="text-xs font-medium text-text-muted">Delivery zone</dt>
                            <dd className="mt-1 font-mono text-xs tabular-nums text-text">{snapshot.destination.zone_id}</dd>
                          </div>
                        )}
                      </dl>
                    );
                  })()}

                  {receiptError && <PortalErrorMessage message={receiptError} />}
                </CardContent>
              </Card>

              {privateView && detail && (
                <>
                  <Card className="rounded-lg border-border bg-surface">
                    <CardContent className="p-6">
                      <CourierDeliverySection detail={detail} token={token ?? null} />
                    </CardContent>
                  </Card>

                  <Card className="rounded-lg border-border bg-surface">
                    <CardContent className="space-y-5 p-6">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <ParcelAddressCard
                          label="Pickup"
                          address={detail.pickup}
                          fallbackZone={detail.origin_zone_id}
                        />
                        <ParcelAddressCard
                          label="Dropoff"
                          address={detail.dropoff}
                          fallbackZone={detail.destination_zone_id}
                        />
                      </div>
                      <Separator />
                      <ParcelFeeSection detail={detail} />
                    </CardContent>
                  </Card>
                </>
              )}
            </div>

            <Card className="rounded-lg border-border bg-surface lg:col-span-5">
              <CardHeader className="border-b border-border-subtle px-6 py-4">
                <h3 className="font-display text-base font-semibold text-text">Milestone history</h3>
              </CardHeader>
              <CardContent className="p-6">
                <MilestoneRail
                  entries={Array.from(
                    new Map(snapshot.milestones.map(event => [`${event.status}-${event.timestamp}`, event])).entries(),
                  )
                    .sort(([, first], [, second]) => Date.parse(first.timestamp) - Date.parse(second.timestamp))
                    .map(([id, event]) => ({
                      id,
                      time: event.timestamp,
                      title: statusLabel(event.status),
                      detail: privateView && (
                        <>
                          {event.actor_role && (
                            <p className="text-xs text-text-muted">Updated by {statusLabel(event.actor_role)}</p>
                          )}
                          {event.reason_code && (
                            <p className="text-xs text-text-muted">Reason {statusLabel(event.reason_code)}</p>
                          )}
                        </>
                      ),
                    }))}
                />
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <AssistantChat token={token} role={user?.role} />
    </PortalLayout>
  );
}
