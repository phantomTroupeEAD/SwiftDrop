import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  Truck,
  User,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { ProofPhotoPreview } from '@/features/customer-merchant/portal/ProofPhotoPreview';
import { googleMapsPinUrl, hasCoordinates } from '@/shared/lib/google-maps';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { ApiError } from '../api';
import { Banner } from '../admin-console/ui';
import type { ZoneOption } from '../fleet/fleetApi';
import type {
  DeliveryHistoryData,
  ParcelParticipants,
  ParcelSummary,
} from './shipmentsApi';
import type { AuthenticatedTracking } from '../tracking/trackingApi';

const LIFECYCLE_STEPS = [
  { id: 'CREATED', label: 'Created' },
  { id: 'ASSIGNED', label: 'Assigned' },
  { id: 'PICKED_UP', label: 'Picked Up' },
  { id: 'IN_TRANSIT', label: 'In Transit' },
  { id: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { id: 'DELIVERED', label: 'Delivered' },
];

const STATUS_VARIANT: Record<string, 'success' | 'neutral' | 'warning' | 'error' | 'active'> = {
  DELIVERED: 'success',
  OUT_FOR_DELIVERY: 'warning',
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

function formatWhen(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Colombo',
  });
}

function formatCurrency(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

interface ShipmentJourneyDialogProps {
  parcel: ParcelSummary | null;
  zones: ZoneOption[];
  isAdmin: boolean;
  loading: boolean;
  error: ApiError | null;
  tracking: AuthenticatedTracking | null;
  participants: ParcelParticipants | null;
  participantsError?: string | null;
  deliveryHistory: DeliveryHistoryData | null;
  onRetry: () => void;
  onClose: () => void;
}

export const ShipmentJourneyDialog: React.FC<ShipmentJourneyDialogProps> = ({
  parcel,
  zones,
  isAdmin,
  loading,
  error,
  tracking,
  participants,
  participantsError,
  deliveryHistory,
  onRetry,
  onClose,
}) => {
  const { accessToken } = useAuth();
  const [copied, setCopied] = useState(false);

  const zoneLabel = (zoneId?: string) => {
    if (!zoneId) return '—';
    return zones.find((z) => z.id === zoneId)?.name ?? zoneId;
  };

  const copyTracking = () => {
    if (!parcel) return;
    void navigator.clipboard?.writeText(parcel.tracking_number).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const currentStatus = tracking?.status || parcel?.status || '';
  const activeStepIndex = LIFECYCLE_STEPS.findIndex((s) => s.id === currentStatus);
  const isException =
    currentStatus === 'ATTEMPT_FAILED' ||
    currentStatus === 'RETURNED' ||
    currentStatus === 'CANCELLED';

  return (
    <Dialog open={!!parcel} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto" data-testid="shipment-journey-dialog">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-lg font-bold">Shipment Journey</DialogTitle>
              {currentStatus && (
                <Badge variant={STATUS_VARIANT[currentStatus] ?? 'neutral'}>
                  {humanizeStatus(currentStatus)}
                </Badge>
              )}
              {parcel?.service_level && (
                <Badge variant="outline">{parcel.service_level}</Badge>
              )}
            </div>
          </div>
          {parcel && (
            <DialogDescription className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-text-muted">
              <span>{parcel.tracking_number}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={copyTracking}
              >
                {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </Button>
            </DialogDescription>
          )}
        </DialogHeader>

        {loading ? (
          <div className="grid gap-4 px-6 py-5">
            <Skeleton className="h-12 w-full" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
            <Skeleton className="h-40 w-full" />
          </div>
        ) : error ? (
          <div className="px-6 py-5">
            <Banner
              tone="err"
              reference={error.correlationId}
              action={
                <Button variant="outline" size="sm" onClick={onRetry} className="touch:min-h-[44px] text-xs">
                  Retry
                </Button>
              }
            >
              {error.message}
            </Banner>
          </div>
        ) : parcel ? (
          <div className="grid gap-5 px-6 py-5">
            {/* Lifecycle Progress Rail */}
            <div className="rounded-md border border-border bg-surface-subtle p-3">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Delivery progress">
                {LIFECYCLE_STEPS.map((step, idx) => {
                  const completed = activeStepIndex > idx || (activeStepIndex === idx && currentStatus === 'DELIVERED');
                  const current = activeStepIndex === idx && currentStatus !== 'DELIVERED';
                  return (
                    <div key={step.id} className="grid gap-1 text-center">
                      <div
                        className={`h-1.5 rounded-full ${
                          completed
                            ? 'bg-status-success-text'
                            : current
                              ? 'bg-primary'
                              : isException && idx === 0
                                ? 'bg-status-warning-text'
                                : 'bg-border'
                        }`}
                      />
                      <span
                        className={`text-xs ${
                          current || completed ? 'font-semibold text-text' : 'text-text-muted'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
              {isException && (
                <p className="mt-2 text-xs font-medium text-status-warning-text">
                  Exception state: {humanizeStatus(currentStatus)}
                </p>
              )}
            </div>

            {/* Involved People & Links */}
            {participantsError && (
              <Banner tone="attn">{participantsError}</Banner>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-border bg-surface p-3.5 grid gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  <Truck size={14} aria-hidden="true" /> Dispatch &amp; Delivery Team
                </div>
                <div className="grid gap-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-text-muted">Assigned courier</div>
                      {participants?.courier ? (
                        <>
                          <div className="font-semibold text-text">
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
                          <div className="font-semibold text-text">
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
                </div>
              </div>

              <div className="rounded-md border border-border bg-surface p-3.5 grid gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  <User size={14} aria-hidden="true" /> Sender &amp; Recipient
                </div>
                <div className="grid gap-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-text-muted">
                        {parcel.merchant_id ? 'Merchant / Sender' : 'Sender'}
                      </div>
                      <div className="font-semibold text-text">
                        {participants?.merchant_name ||
                          participants?.sender?.name ||
                          parcel.pickup?.contact_name ||
                          'Customer'}
                      </div>
                      <div className="text-text-muted tabular-nums">
                        {participants?.sender?.phone || parcel.pickup?.contact_phone || '—'}
                        {participants?.sender?.email ? ` · ${participants.sender.email}` : ''}
                      </div>
                    </div>
                    {isAdmin && parcel.merchant_id && (
                      <Button asChild variant="outline" size="sm" className="h-7 px-2 text-xs shrink-0">
                        <Link to={`/ops/merchants/${encodeURIComponent(parcel.merchant_id)}`}>
                          Merchant <ExternalLink size={11} aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                  </div>

                  <Separator />

                  <div>
                    <div className="text-text-muted">Recipient</div>
                    <div className="font-semibold text-text">{parcel.recipient_name || '—'}</div>
                    <div className="text-text-muted tabular-nums">{parcel.recipient_phone || '—'}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Route & Package Specs */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-border bg-surface-subtle p-3.5 grid gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-text-muted">
                  <MapPin size={14} aria-hidden="true" /> Route &amp; Addresses
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-medium text-text">
                  <span>{zoneLabel(parcel.origin_zone_id)}</span>
                  <ArrowRight size={12} className="text-text-muted" aria-hidden="true" />
                  <span>{zoneLabel(parcel.destination_zone_id)}</span>
                </div>
                <div className="grid gap-1 text-text-muted">
                  <div>
                    <span className="font-medium text-text">Pickup:</span>{' '}
                    {parcel.pickup?.address_line1
                      ? `${parcel.pickup.address_line1}, ${parcel.pickup.city} ${parcel.pickup.postal_code}`
                      : zoneLabel(parcel.origin_zone_id)}
                    {hasCoordinates(parcel.pickup?.latitude, parcel.pickup?.longitude) && (
                      <>
                        {' '}
                        <a
                          href={googleMapsPinUrl(parcel.pickup!.latitude!, parcel.pickup!.longitude!)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-mono tabular-nums text-primary hover:underline"
                        >
                          View pin <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      </>
                    )}
                  </div>
                  <div>
                    <span className="font-medium text-text">Dropoff:</span>{' '}
                    {parcel.dropoff?.address_line1
                      ? `${parcel.dropoff.address_line1}, ${parcel.dropoff.city} ${parcel.dropoff.postal_code}`
                      : tracking?.destination.city || zoneLabel(parcel.destination_zone_id)}
                    {hasCoordinates(parcel.dropoff?.latitude, parcel.dropoff?.longitude) && (
                      <>
                        {' '}
                        <a
                          href={googleMapsPinUrl(parcel.dropoff!.latitude!, parcel.dropoff!.longitude!)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-mono tabular-nums text-primary hover:underline"
                        >
                          View pin <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-border bg-surface-subtle p-3.5 grid gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-text-muted">
                  <Package size={14} aria-hidden="true" /> Package &amp; Billing
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-text-muted">Weight</div>
                    <div className="font-mono font-semibold tabular-nums text-text">
                      {parcel.weight?.actual_kg ?? 0} kg (chg {parcel.weight?.chargeable_kg ?? 0} kg)
                    </div>
                  </div>
                  <div>
                    <div className="text-text-muted">Dimensions</div>
                    <div className="font-mono font-semibold tabular-nums text-text">
                      {parcel.dimensions
                        ? `${parcel.dimensions.length_cm}×${parcel.dimensions.width_cm}×${parcel.dimensions.height_cm} cm`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-text-muted">Fee</div>
                    <div className="font-mono font-semibold tabular-nums text-text">
                      {formatCurrency(parcel.delivery_fee_cents ?? 0, parcel.currency ?? 'LKR')}
                    </div>
                  </div>
                  <div>
                    <div className="text-text-muted">Attempts</div>
                    <div className="font-mono font-semibold tabular-nums text-text">
                      {parcel.attempt_count ?? 0} / {parcel.max_attempts ?? 3}
                    </div>
                  </div>
                </div>
                {(parcel.item_description || parcel.special_instructions) && (
                  <div className="border-t border-border pt-1.5 text-text-muted">
                    {parcel.item_description && <div>Item: {parcel.item_description}</div>}
                    {parcel.special_instructions && <div>Note: {parcel.special_instructions}</div>}
                  </div>
                )}
              </div>
            </div>

            {/* Delivery Attempts / POD */}
            {(deliveryHistory?.attempts?.length ?? 0) > 0 && (
              <div className="grid gap-2">
                <h4 className="text-sm font-semibold text-text">Delivery Attempts &amp; Proof</h4>
                <div className="grid gap-2">
                  {(deliveryHistory?.attempts ?? []).map((att) => {
                    const hasProof =
                      (att.outcome === 'SUCCESS' || att.outcome === 'DELIVERED') &&
                      (att.proof_type === 'PHOTO' ||
                        att.proof_type === 'SIGNATURE' ||
                        Boolean(att.proof_attachment_url));
                    return (
                      <div
                        key={att.attempt_id || att.id || att.attempt_number}
                        className="grid gap-3 rounded-md border border-border bg-surface p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="grid gap-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">Attempt #{att.attempt_number}</span>
                              <Badge variant={att.outcome === 'DELIVERED' || att.outcome === 'SUCCESS' ? 'success' : 'warning'}>
                                {humanizeStatus(att.outcome)}
                              </Badge>
                              {att.proof_type && (
                                <Badge variant="neutral" className="font-mono">
                                  {att.proof_type}
                                </Badge>
                              )}
                              {att.failure_reason_code && (
                                <Badge variant="outline">{att.failure_reason_code}</Badge>
                              )}
                            </div>
                            <div className="text-text-muted">
                              {att.received_by_name ? `Received by ${att.received_by_name}` : ''}
                              {att.notes ? `${att.received_by_name ? ' · ' : ''}${att.notes}` : ''}
                            </div>
                          </div>
                          <span className="font-mono text-text-muted tabular-nums">
                            {formatWhen(att.attempted_at)}
                          </span>
                        </div>
                        {hasProof && parcel && accessToken && (
                          <ProofPhotoPreview
                            proofUrl={`/api/v1/parcels/${encodeURIComponent(parcel.id)}/proof`}
                            proofType={att.proof_type || 'PHOTO'}
                            trackingNumber={parcel.tracking_number}
                            token={accessToken}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Milestone Timeline */}
            <div className="grid gap-3">
              <h4 className="text-sm font-semibold text-text">Milestone Timeline</h4>
              {!tracking || tracking.milestones.length === 0 ? (
                <p className="text-sm text-text-muted">No milestone history available for this shipment.</p>
              ) : (
                <ol className="grid gap-3" aria-label="Tracking milestones">
                  {tracking.milestones.map((m, index) => {
                    const isLatest = index === tracking.milestones.length - 1;
                    return (
                      <li key={`${m.status}-${m.timestamp}-${index}`} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border ${
                              isLatest ? 'bg-primary text-primary-foreground' : 'bg-surface-subtle text-text-muted'
                            }`}
                            aria-hidden="true"
                          >
                            <CheckCircle2 size={12} strokeWidth={2.5} />
                          </span>
                          {!isLatest && <span className="mt-1 w-px flex-1 bg-border" aria-hidden="true" />}
                        </div>
                        <div className="flex-1 pb-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={STATUS_VARIANT[m.status] ?? 'neutral'}>
                                {humanizeStatus(m.status)}
                              </Badge>
                              {m.actor_role && (
                                <span className="text-xs text-text-muted">
                                  by {m.actor_role}
                                </span>
                              )}
                              {m.reason_code && <Badge variant="warning">{m.reason_code}</Badge>}
                            </div>
                            <span className="flex items-center gap-1 font-mono text-xs tabular-nums text-text-muted">
                              <Clock size={12} aria-hidden="true" />
                              {formatWhen(m.timestamp)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-text-muted">{m.description}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        ) : null}

        <DialogFooter className="flex-wrap gap-2">
          {parcel && (
            <Button asChild variant="outline" size="sm" className="touch:min-h-[44px]">
              <Link to={`/ops/tracking?tracking=${encodeURIComponent(parcel.tracking_number)}`}>
                Open in Lookup <ExternalLink size={13} aria-hidden="true" />
              </Link>
            </Button>
          )}
          <Button type="button" onClick={onClose} className="touch:min-h-[44px]">
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
