import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Navigation,
  Phone,
  Play,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { Checkbox } from '@/shared/components/ui/checkbox';
import {
  formatWeightKg,
  formatZoneName,
  statusLabel,
} from '@/features/customer-merchant/portal/api';
import { googleMapsPinUrl, googleMapsQueryUrl, hasCoordinates } from '@/shared/lib/google-maps';
import { formatAssignedAge, type CourierTask } from './courierApi';

export function StopCard({
  task,
  isFocused = false,
  isSelected,
  onToggleSelect,
  onStartRun,
  onOpenProof,
  onOpenFailure,
  onOpenHistory,
  pending,
  sunlightMode,
}: {
  task: CourierTask;
  isFocused?: boolean;
  isSelected: boolean;
  onToggleSelect: (checked: boolean) => void;
  onStartRun: () => void;
  onOpenProof: () => void;
  onOpenFailure: () => void;
  onOpenHistory: () => void;
  pending: boolean;
  sunlightMode: boolean;
}) {
  const address = [task.delivery_street, task.delivery_city, task.delivery_postal_code]
    .filter(Boolean)
    .join(', ');
  const hasExactPin = hasCoordinates(task.delivery_latitude, task.delivery_longitude);
  const hasFallbackPin = hasCoordinates(task.fallback_latitude, task.fallback_longitude);
  const ageText = formatAssignedAge(task.assigned_at);
  const isAssigned = task.current_status === 'ASSIGNED';
  const isOutForDelivery = task.current_status === 'OUT_FOR_DELIVERY';
  const isRetry = task.current_status === 'ATTEMPT_FAILED';

  const metaParts: string[] = [];
  if (task.destination_zone) metaParts.push(formatZoneName(task.destination_zone));
  if (typeof task.weight_kg === 'number' && task.weight_kg > 0) {
    metaParts.push(formatWeightKg(task.weight_kg));
  }
  if (hasExactPin) metaParts.push('Exact pin');
  else if (hasFallbackPin) metaParts.push('Town area');
  if (ageText) metaParts.push(ageText);

  const navHref = hasExactPin
    ? googleMapsPinUrl(task.delivery_latitude!, task.delivery_longitude!)
    : address
      ? googleMapsQueryUrl(address)
      : hasFallbackPin
        ? googleMapsPinUrl(task.fallback_latitude!, task.fallback_longitude!)
        : null;

  const navLabel = hasExactPin ? 'Navigate' : address ? 'Directions' : 'Town area';

  return (
    <Card
      data-testid="courier-task"
      className={`group overflow-hidden rounded-xl bg-surface tp-card-interactive tp-fade-up ${
        isSelected
          ? 'border-primary ring-1 ring-primary/30'
          : sunlightMode
            ? 'border-2 border-text'
            : isFocused
              ? 'border-border-strong'
              : 'border-border'
      }`}
    >
      {/* Subtle 2px top accent bar only for focused/active delivery */}
      {isFocused && (
        <div className="h-0.5 w-full bg-primary" aria-hidden="true" />
      )}

      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Top row: Tracking ID + Status pill */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {isAssigned && (
              <Checkbox
                checked={isSelected}
                disabled={pending}
                onCheckedChange={(checked) => onToggleSelect(Boolean(checked))}
                aria-label={`Select ${task.tracking_number} for batch start`}
                className="size-5 shrink-0"
              />
            )}
            <span className="truncate font-mono text-xs font-medium tabular-nums text-text-muted">
              {task.tracking_number}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {(task.attempt_count ?? 0) > 0 && (
              <span className="font-mono text-xs font-medium tabular-nums text-status-warning-ink">
                Attempt {task.attempt_count}/3
              </span>
            )}
            <Badge
              variant={isOutForDelivery ? 'active' : isAssigned ? 'neutral' : 'warning'}
              className="font-medium"
            >
              {statusLabel(task.current_status)}
            </Badge>
          </div>
        </div>

        {/* Core Stop Identity: Crisp Typographic Hierarchy */}
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold leading-snug tracking-tight text-text">
            {task.recipient_name}
          </h2>
          <p className="text-sm leading-relaxed text-text-muted">{address}</p>

          {/* Quiet dot-separated telemetry metadata instead of noisy badge clutter */}
          {metaParts.length > 0 && (
            <p className="pt-1 font-mono text-xs tabular-nums text-text-subtle">
              {metaParts.join(' · ')}
            </p>
          )}
        </div>

        {/* Handling note only when present */}
        {task.handling_instructions && (
          <div className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-medium text-status-warning-ink">
            {task.handling_instructions}
          </div>
        )}

        {/* Quick Utility Strip: Quiet Surface-Subtle Buttons (48px height for gloved thumbs) */}
        <div className="flex items-center gap-2 pt-0.5">
          {task.recipient_phone && (
            <Button
              asChild
              variant="secondary"
              className="min-h-12 flex-1 gap-2 rounded-lg bg-surface-subtle text-text hover:bg-surface-active font-medium tp-press"
            >
              <a href={`tel:${task.recipient_phone}`}>
                <Phone className="size-4 text-text-muted" strokeWidth={1.75} aria-hidden="true" />
                Call
              </a>
            </Button>
          )}

          {navHref && (
            <Button
              asChild
              variant="secondary"
              className="min-h-12 flex-1 gap-2 rounded-lg bg-surface-subtle text-text hover:bg-surface-active font-medium tp-press"
            >
              <a
                href={navHref}
                target="_blank"
                rel="noreferrer"
                aria-label={`${navLabel} for ${task.tracking_number}`}
              >
                <Navigation
                  className="size-4 text-text-muted"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {navLabel}
              </a>
            </Button>
          )}

          {((task.attempt_count ?? 0) > 0 || isRetry) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="min-h-12 w-12 shrink-0 rounded-lg border border-border text-text-muted hover:bg-surface-subtle hover:text-text tp-press"
              disabled={pending}
              data-testid="view-attempt-history-btn"
              aria-label={`View attempt history (${task.attempt_count ?? 0})`}
              title="View attempt history"
              onClick={onOpenHistory}
            >
              <ClipboardList className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          )}
        </div>

        {/* Primary Action Footer (48px gloved thumb target) */}
        <div className="border-t border-border-subtle pt-3">
          {(isAssigned || isRetry) && (
            <Button
              type="button"
              className="min-h-12 w-full gap-2 rounded-lg font-semibold tp-press"
              disabled={pending}
              data-testid="courier-start-run"
              onClick={onStartRun}
            >
              <Play className="size-4" strokeWidth={1.75} aria-hidden="true" />
              {pending
                ? 'Starting…'
                : isRetry
                  ? 'Start retry delivery'
                  : 'Start delivery'}
            </Button>
          )}

          {isOutForDelivery && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                className="min-h-12 gap-2 rounded-lg font-semibold tp-press"
                disabled={pending}
                onClick={onOpenProof}
              >
                <CheckCircle2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
                Deliver
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-12 gap-2 rounded-lg border-border text-text-muted hover:border-status-error-border hover:bg-status-error-bg hover:text-status-error-ink font-semibold tp-press"
                disabled={pending}
                onClick={onOpenFailure}
              >
                <AlertTriangle className="size-4" strokeWidth={1.75} aria-hidden="true" />
                Failed
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
