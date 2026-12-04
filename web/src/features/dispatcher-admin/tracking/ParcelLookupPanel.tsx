import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  Search,
  Tag,
  Truck,
  User,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { extractTrackingNumber } from '@/features/customer-merchant/portal/api';
import { googleMapsPinUrl, hasCoordinates } from '@/shared/lib/google-maps';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Separator } from '@/shared/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { ApiError } from '../api';
import { Banner, Busy, FieldError, FieldHint, formatWhen } from '../admin-console/ui';
import { listZoneOptions, type ZoneOption } from '../fleet/fleetApi';
import {
  getDeliveryHistory,
  getParcelById,
  getParcelHistory,
  getParcelParticipants,
  type DeliveryHistoryData,
  type ParcelHistoryData,
  type ParcelParticipants,
  type ParcelSummary,
} from '../shipments/shipmentsApi';
import {
  getParcelTracking,
  isValidTrackingNumber,
  type AuthenticatedTracking,
} from './trackingApi';

const STATUS_VARIANT: Record<string, 'success' | 'neutral' | 'warning' | 'error'> = {
  DELIVERED: 'success',
  OUT_FOR_DELIVERY: 'neutral',
  IN_TRANSIT: 'neutral',
  PICKED_UP: 'neutral',
  ASSIGNED: 'neutral',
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
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

interface ParcelLookupPanelProps {
  token: string | null;
}

export const ParcelLookupPanel: React.FC<ParcelLookupPanelProps> = ({ token }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [searchParams] = useSearchParams();
  const [zones, setZones] = useState<ZoneOption[]>([]);
  const [query, setQuery] = useState(() => searchParams.get('tracking') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<AuthenticatedTracking | null>(null);
  const [parcelDetail, setParcelDetail] = useState<ParcelSummary | null>(null);
  const [parcelHistory, setParcelHistory] = useState<ParcelHistoryData | null>(null);
  const [participants, setParticipants] = useState<ParcelParticipants | null>(null);
  const [participantsError, setParticipantsError] = useState<string | null>(null);
  const [deliveryHistory, setDeliveryHistory] = useState<DeliveryHistoryData | null>(null);
  const [searchedQuery, setSearchedQuery] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [recentLookups, setRecentLookups] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('swiftdrop-ops-recent-lookups-v1') || '[]');
      return Array.isArray(saved) ? saved.slice(0, 5) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let active = true;
    listZoneOptions()
      .then((z) => {
        if (active) setZones(z);
      })
      .catch(() => {
        // Non-blocking: zone IDs remain visible as fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const zoneLabel = (zoneId?: string) => {
    if (!zoneId) return '—';
    return zones.find((z) => z.id === zoneId)?.name ?? zoneId;
  };

  const runLookup = useCallback(
    async (raw: string) => {
      const extracted = extractTrackingNumber(raw);
      const clean = (extracted || raw.trim()).toUpperCase();
      setApiError(null);
      if (!clean) {
        setError('Enter a tracking number to search');
        return;
      }
      if (!isValidTrackingNumber(clean)) {
        setError('Tracking number must match format SD-YYYYMMDD-XXXXXX (e.g. SD-20261025-A8F3K2)');
        return;
      }
      setQuery(clean);
      setRecentLookups((prev) => {
        const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 5);
        try {
          localStorage.setItem('swiftdrop-ops-recent-lookups-v1', JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setError(null);
      setLoading(true);
      setSearchedQuery(clean);
      setParcelDetail(null);
      setParcelHistory(null);
      setParticipants(null);
      setParticipantsError(null);
      setDeliveryHistory(null);

      try {
        const res = await getParcelTracking(token, clean);
        setResult(res);

        const [detailRes, histRes, partRes, delRes] = await Promise.allSettled([
          getParcelById(token, res.parcel_id),
          getParcelHistory(token, res.parcel_id),
          getParcelParticipants(token, res.parcel_id),
          getDeliveryHistory(token, res.parcel_id),
        ]);

        setParcelDetail(detailRes.status === 'fulfilled' ? detailRes.value : null);
        setParcelHistory(histRes.status === 'fulfilled' ? histRes.value : null);
        setParticipants(partRes.status === 'fulfilled' ? partRes.value : null);
        if (partRes.status === 'rejected') {
          const reason = partRes.reason;
          setParticipantsError(
            reason instanceof ApiError
              ? `Participant details unavailable (${reason.status || reason.code}): ${reason.message}`
              : 'Participant details could not be loaded.',
          );
        }
        setDeliveryHistory(delRes.status === 'fulfilled' ? delRes.value : null);
      } catch (err) {
        setResult(null);
        setApiError(err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', "Couldn't look up this parcel."));
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    const initial = searchParams.get('tracking');
    if (initial && isValidTrackingNumber(initial.trim().toUpperCase())) {
      setQuery(initial.trim().toUpperCase());
      void runLookup(initial);
    }
  }, [searchParams, runLookup]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookup(query);
  };

  const copyTracking = () => {
    if (!result) return;
    void navigator.clipboard?.writeText(result.tracking_number).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const actorNames = participants?.actor_names ?? {};
  const auditRows = parcelHistory?.history ?? [];

  return (
    <div className="grid gap-6" data-testid="parcel-tracking-lookup">
      <Card role="region" aria-labelledby="tracking-search-title">
        <CardHeader>
          <CardTitle id="tracking-search-title">Find shipment</CardTitle>
          <CardDescription>
            Look up any parcel by tracking number to inspect involved personnel, route &amp; fee details, delivery attempts, and the complete operational audit log.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} noValidate className="grid max-w-xl gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="tracking-input">Tracking number</Label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <Input
                    id="tracking-input"
                    data-testid="tracking-search-input"
                    className="font-mono uppercase tabular-nums"
                    placeholder="SD-20261025-A8F3K2"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setError(null);
                    }}
                    disabled={loading}
                    autoComplete="off"
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'tracking-input-error' : 'tracking-input-hint'}
                  />
                </div>
                <Button
                  type="submit"
                  disabled={loading}
                  data-testid="tracking-search-btn"
                  className="min-h-10 sm:min-h-9"
                >
                  {loading ? <Busy label="Searching…" /> : <><Search aria-hidden="true" /> Search</>}
                </Button>
              </div>
              {error ? (
                <FieldError id="tracking-input-error">{error}</FieldError>
              ) : (
                <FieldHint id="tracking-input-hint">
                  Format: SD-YYYYMMDD-XXXXXX (or paste a full tracking URL)
                </FieldHint>
              )}
              {recentLookups.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs text-text-muted">Recent:</span>
                  {recentLookups.map((item) => (
                    <Button
                      key={item}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-full px-2.5 font-mono text-xs tabular-nums"
                      onClick={() => void runLookup(item)}
                    >
                      {item}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {apiError && (
        <Banner
          tone="err"
          reference={apiError.correlationId}
          testId="tracking-error-banner"
          action={
            <div className="mt-2">
              <Button type="button" variant="outline" size="sm" onClick={handleSearch}>
                Retry lookup
              </Button>
            </div>
          }
        >
          {apiError.status === 404
            ? `No parcel found with tracking number "${searchedQuery}". Check the digits and try again.`
            : apiError.status === 403
            ? 'Your account does not have operational oversight permissions to track this parcel.'
            : apiError.message || 'Could not fetch tracking records. Please try again.'}
        </Banner>
      )}

      {result && (
        <div className="grid gap-6">
          <Card role="region" aria-labelledby="tracking-result-title">
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-4 space-y-0">
              <div className="grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Package className="text-text-muted" size={20} aria-hidden="true" />
                  <CardTitle id="tracking-result-title" className="font-mono text-xl tabular-nums">
                    {result.tracking_number}
                  </CardTitle>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={copyTracking}
                  >
                    {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </Button>
                  <Badge variant={STATUS_VARIANT[result.status] ?? 'neutral'}>
                    {humanizeStatus(result.status)}
                  </Badge>
                  {parcelDetail?.service_level && (
                    <Badge variant="outline">{parcelDetail.service_level}</Badge>
                  )}
                </div>
                <CardDescription className="text-text">
                  {result.status_description}
                </CardDescription>
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-text-muted">
                  <span>Parcel ID: {result.parcel_id}</span>
                  {parcelDetail && <span>Version: v{parcelDetail.version}</span>}
                  {parcelDetail && <span>Created: {formatWhen(parcelDetail.created_at)}</span>}
                  {parcelDetail && <span>Updated: {formatWhen(parcelDetail.updated_at)}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {result.status === 'ATTEMPT_FAILED' && (
                  <Button asChild variant="outline" size="sm" className="touch:min-h-[44px]">
                    <Link to="/ops/failed-deliveries">
                      Go to Failed deliveries <ArrowRight aria-hidden="true" className="ml-1" />
                    </Link>
                  </Button>
                )}
                {result.status === 'CREATED' && (
                  <Button asChild variant="outline" size="sm" className="touch:min-h-[44px]">
                    <Link to="/ops/dispatch">
                      Go to Dispatch board <ArrowRight aria-hidden="true" className="ml-1" />
                    </Link>
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-text-muted">
                  <MapPin size={14} aria-hidden="true" /> Destination City
                </div>
                <div className="mt-1 text-base font-semibold text-text">
                  {result.destination.city || 'Not specified'}
                </div>
              </div>

              <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-text-muted">
                  <Tag size={14} aria-hidden="true" /> Postal Code
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-text">
                  {result.destination.postal_code || '—'}
                </div>
              </div>

              <div className="rounded-md border border-border bg-surface-subtle p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-text-muted">
                  <Tag size={14} aria-hidden="true" /> Routing Zone
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-text">
                  {zoneLabel(result.destination.zone_id)}
                </div>
              </div>
            </CardContent>
          </Card>

          {participantsError && <Banner tone="attn">{participantsError}</Banner>}

          {/* Involved People & Links */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card role="region" aria-labelledby="tracking-team-title">
              <CardHeader className="pb-3">
                <CardTitle id="tracking-team-title" className="flex items-center gap-2 text-sm font-semibold">
                  <Truck size={15} aria-hidden="true" /> Dispatch &amp; Delivery Team
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-text-muted">Assigned courier</div>
                    {participants?.courier ? (
                      <>
                        <div className="text-sm font-semibold text-text">
                          {participants.courier.name || participants.courier.employee_code}
                        </div>
                        <div className="font-mono text-text-muted">
                          {participants.courier.employee_code}
                          {participants.courier.vehicle_type ? ` · ${participants.courier.vehicle_type}` : ''}
                          {participants.courier.phone ? ` · ${participants.courier.phone}` : ''}
                        </div>
                      </>
                    ) : (
                      <div className="text-text-muted">Not assigned yet</div>
                    )}
                  </div>
                  {participants?.courier && (
                    <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs shrink-0">
                      <Link to={`/ops/couriers/${encodeURIComponent(participants.courier.id)}`}>
                        Profile <ExternalLink size={11} aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                </div>

                <Separator />

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-text-muted">Assigned by (Dispatcher)</div>
                    {participants?.assigned_by ? (
                      <>
                        <div className="text-sm font-semibold text-text">
                          {participants.assigned_by.name || 'Dispatcher'}
                        </div>
                        <div className="text-text-muted">
                          {participants.assigned_by.email || participants.assigned_by.role}
                          {participants.assigned_at ? ` · ${formatWhen(participants.assigned_at)}` : ''}
                        </div>
                      </>
                    ) : (
                      <div className="text-text-muted">—</div>
                    )}
                  </div>
                  {isAdmin && participants?.assigned_by && (
                    <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs shrink-0">
                      <Link to="/ops/users">Users</Link>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card role="region" aria-labelledby="tracking-parties-title">
              <CardHeader className="pb-3">
                <CardTitle id="tracking-parties-title" className="flex items-center gap-2 text-sm font-semibold">
                  <User size={15} aria-hidden="true" /> Sender &amp; Recipient
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-text-muted">
                      {parcelDetail?.merchant_id ? 'Merchant / Sender' : 'Sender'}
                    </div>
                    <div className="text-sm font-semibold text-text">
                      {participants?.merchant_name ||
                        participants?.sender?.name ||
                        parcelDetail?.pickup?.contact_name ||
                        'Customer'}
                    </div>
                    <div className="text-text-muted tabular-nums">
                      {participants?.sender?.phone || parcelDetail?.pickup?.contact_phone || '—'}
                      {participants?.sender?.email ? ` · ${participants.sender.email}` : ''}
                    </div>
                  </div>
                  {isAdmin && parcelDetail?.merchant_id && (
                    <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs shrink-0">
                      <Link to={`/ops/merchants/${encodeURIComponent(parcelDetail.merchant_id)}`}>
                        Merchant <ExternalLink size={11} aria-hidden="true" />
                      </Link>
                    </Button>
                  )}
                </div>

                <Separator />

                <div>
                  <div className="text-text-muted">Recipient</div>
                  <div className="text-sm font-semibold text-text">
                    {parcelDetail?.recipient_name || parcelDetail?.dropoff?.contact_name || '—'}
                  </div>
                  <div className="text-text-muted tabular-nums">
                    {parcelDetail?.recipient_phone || parcelDetail?.dropoff?.contact_phone || '—'}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Route, Specs & Fee */}
          {parcelDetail && (
            <Card role="region" aria-labelledby="tracking-specs-title">
              <CardHeader className="pb-3">
                <CardTitle id="tracking-specs-title" className="flex items-center gap-2 text-sm font-semibold">
                  <Package size={15} aria-hidden="true" /> Route, Specifications &amp; Fee
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-md border border-border bg-surface-subtle p-3">
                    <div className="text-text-muted">Pickup ({zoneLabel(parcelDetail.origin_zone_id)})</div>
                    <div className="mt-1 font-medium text-text">
                      {parcelDetail.pickup?.address_line1 || '—'}
                    </div>
                    <div className="text-text-muted">
                      {parcelDetail.pickup?.city || ''} {parcelDetail.pickup?.postal_code || ''}
                    </div>
                    {hasCoordinates(parcelDetail.pickup?.latitude, parcelDetail.pickup?.longitude) && (
                      <a
                        href={googleMapsPinUrl(parcelDetail.pickup!.latitude!, parcelDetail.pickup!.longitude!)}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-mono tabular-nums text-primary hover:underline"
                      >
                        View pin ({parcelDetail.pickup!.latitude!.toFixed(5)}, {parcelDetail.pickup!.longitude!.toFixed(5)})
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-3">
                    <div className="text-text-muted">Dropoff ({zoneLabel(parcelDetail.destination_zone_id)})</div>
                    <div className="mt-1 font-medium text-text">
                      {parcelDetail.dropoff?.address_line1 || '—'}
                    </div>
                    <div className="text-text-muted">
                      {parcelDetail.dropoff?.city || ''} {parcelDetail.dropoff?.postal_code || ''}
                    </div>
                    {hasCoordinates(parcelDetail.dropoff?.latitude, parcelDetail.dropoff?.longitude) && (
                      <a
                        href={googleMapsPinUrl(parcelDetail.dropoff!.latitude!, parcelDetail.dropoff!.longitude!)}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-mono tabular-nums text-primary hover:underline"
                      >
                        View pin ({parcelDetail.dropoff!.latitude!.toFixed(5)}, {parcelDetail.dropoff!.longitude!.toFixed(5)})
                        <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded-md border border-border bg-surface-subtle p-3">
                    <div className="text-text-muted">Chargeable weight</div>
                    <div className="mt-1 font-mono font-semibold text-text">
                      {parcelDetail.weight.chargeable_kg.toFixed(2)} kg
                    </div>
                    <div className="text-text-muted">Actual {parcelDetail.weight.actual_kg.toFixed(2)} kg</div>
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-3">
                    <div className="text-text-muted">Dimensions</div>
                    <div className="mt-1 font-mono font-semibold text-text">
                      {parcelDetail.dimensions.length_cm}×{parcelDetail.dimensions.width_cm}×
                      {parcelDetail.dimensions.height_cm} cm
                    </div>
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-3">
                    <div className="text-text-muted">Delivery fee</div>
                    <div className="mt-1 font-mono font-semibold tabular-nums text-text">
                      {formatCurrency(parcelDetail.delivery_fee_cents, parcelDetail.currency)}
                    </div>
                  </div>
                  <div className="rounded-md border border-border bg-surface-subtle p-3">
                    <div className="text-text-muted">Attempts</div>
                    <div className="mt-1 font-mono font-semibold text-text">
                      {parcelDetail.attempt_count} / {parcelDetail.max_attempts ?? 3}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Delivery Attempts & Proof */}
          {(deliveryHistory?.attempts?.length ?? 0) > 0 && deliveryHistory && (
            <Card role="region" aria-labelledby="tracking-attempts-title">
              <CardHeader className="pb-3">
                <CardTitle id="tracking-attempts-title" className="text-sm font-semibold">
                  Delivery Attempts &amp; Proof ({deliveryHistory.attempts.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2.5">
                {deliveryHistory.attempts.map((att, idx) => (
                  <div
                    key={att.attempt_id || att.id || idx}
                    className="rounded-md border border-border bg-surface-subtle p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant={att.outcome === 'SUCCESS' ? 'success' : 'warning'}>
                          Attempt #{att.attempt_number}: {att.outcome}
                        </Badge>
                        {att.failure_reason_code && (
                          <span className="font-mono text-text-muted">{att.failure_reason_code}</span>
                        )}
                        {att.proof_type && (
                          <span className="text-text-muted">Proof: {att.proof_type}</span>
                        )}
                      </div>
                      <span className="font-mono text-text-muted">{formatWhen(att.attempted_at)}</span>
                    </div>
                    {att.received_by_name && (
                      <div className="mt-1.5 text-text">Received by: {att.received_by_name}</div>
                    )}
                    {att.notes && <div className="mt-1 text-text-muted">{att.notes}</div>}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Complete Operational Audit Log */}
          <Card role="region" aria-labelledby="milestones-title">
            <CardHeader>
              <CardTitle id="milestones-title">Operational audit log</CardTitle>
              <CardDescription>
                Authoritative chronological record of every status transition, actor, and reason committed to PostgreSQL.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6">
              {auditRows.length > 0 ? (
                <div className="overflow-x-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Timestamp</TableHead>
                        <TableHead>Transition</TableHead>
                        <TableHead>Actor</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead>Event ID</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditRows.map((entry) => {
                        const resolvedName = entry.actor_id ? actorNames[entry.actor_id] : undefined;
                        const roleLabel = entry.actor_role || entry.actor_type;
                        return (
                          <TableRow key={entry.id}>
                            <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-text-muted">
                              {formatWhen(entry.occurred_at)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs">
                              <div className="flex items-center gap-1.5">
                                {entry.from_status && (
                                  <>
                                    <Badge variant="outline">{entry.from_status}</Badge>
                                    <ArrowRight size={12} className="text-text-muted" aria-hidden="true" />
                                  </>
                                )}
                                <Badge variant={STATUS_VARIANT[entry.to_status] ?? 'neutral'}>
                                  {entry.to_status}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-medium text-text">
                                {resolvedName ? `${resolvedName} (${roleLabel})` : roleLabel}
                              </div>
                              {entry.actor_id && (
                                <div className="font-mono text-xs text-text-muted">{entry.actor_id}</div>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-text-muted">
                              {entry.reason ||
                                (entry.from_status
                                  ? `Transitioned from ${entry.from_status} to ${entry.to_status}`
                                  : 'Shipment created and registered in system')}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-text-muted">
                              {entry.id}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              ) : result.milestones.length === 0 ? (
                <p className="text-sm text-text-muted">No milestone history available for this shipment.</p>
              ) : (
                <ol className="relative border-l border-border pl-6" aria-label="Tracking milestones">
                  {result.milestones.map((m, index) => {
                    const isLatest = index === result.milestones.length - 1;
                    return (
                      <li key={`${m.status}-${m.timestamp}-${index}`} className="mb-8 last:mb-2">
                        <span
                          className={`absolute -left-2.5 mt-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border ${
                            isLatest ? 'bg-primary text-primary-foreground' : 'bg-surface text-text-muted'
                          }`}
                          aria-hidden="true"
                        >
                          <CheckCircle2 size={12} strokeWidth={2.5} />
                        </span>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-text">
                              {humanizeStatus(m.status)}
                            </span>
                            <Badge variant={STATUS_VARIANT[m.status] ?? 'neutral'}>
                              {m.status}
                            </Badge>
                            {m.actor_role && (
                              <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-xs text-text-muted">
                                By {m.actor_role}
                              </span>
                            )}
                            {m.reason_code && (
                              <Badge variant="warning">
                                {m.reason_code}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1 font-mono text-xs tabular-nums text-text-muted">
                            <Clock size={12} aria-hidden="true" />
                            {formatWhen(m.timestamp)}
                          </div>
                        </div>

                        <p className="mt-1.5 text-sm text-text-muted">
                          {m.description}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};
