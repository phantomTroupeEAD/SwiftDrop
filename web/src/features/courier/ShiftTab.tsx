import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Power,
  Sun,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Switch } from '@/shared/components/ui/switch';
import { type CourierActivityItem, useCourierStore } from './courierStore';

interface ShiftTabProps {
  shiftStatus: string;
  activeStopCount: number;
  outForDeliveryCount: number;
  activity: CourierActivityItem[];
  onToggleShift: (target: 'ON_SHIFT' | 'OFF_SHIFT') => void;
  shiftPending: boolean;
}

export function ShiftTab({
  shiftStatus,
  activeStopCount,
  outForDeliveryCount,
  activity,
  onToggleShift,
  shiftPending,
}: ShiftTabProps) {
  const { sunlightMode, setSunlightMode } = useCourierStore();
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  const isOnShift = shiftStatus === 'ON_SHIFT' || shiftStatus === 'ON_DUTY';
  const deliveredCount = activity.filter((a) => a.outcome === 'DELIVERED').length;
  const failedCount = activity.filter((a) => a.outcome === 'FAILED').length;

  const handleShiftButton = () => {
    if (isOnShift) {
      if (outForDeliveryCount > 0) {
        setConfirmEndOpen(true);
        return;
      }
      onToggleShift('OFF_SHIFT');
    } else {
      onToggleShift('ON_SHIFT');
    }
  };

  return (
    <div className="space-y-6 max-w-xl mx-auto tp-fade-up">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-text">
          Shift &amp; settings
        </h1>
        <p className="text-sm text-text-muted">
          Manage your dispatch availability and outdoor readability.
        </p>
      </div>

      {/* Primary Shift Control */}
      <Card className="rounded-2xl border-border">
        <CardContent className="p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-display text-base font-semibold text-text">Dispatch availability</p>
              <p className="text-xs text-text-muted">
                {isOnShift
                  ? 'Dispatchers can assign nearby parcels to your route.'
                  : 'Start your shift when ready to accept deliveries.'}
              </p>
            </div>
            <Badge variant={isOnShift ? 'success' : 'neutral'}>
              {isOnShift ? 'On shift' : 'Off shift'}
            </Badge>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-border-subtle py-4">
            <div>
              <p className="text-xs text-text-subtle">Active stops</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-text mt-0.5">
                {activeStopCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-text-subtle">Delivered</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-status-success-ink mt-0.5">
                {deliveredCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-text-subtle">Failed</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-status-error-ink mt-0.5">
                {failedCount}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant={isOnShift ? 'outline' : 'default'}
            disabled={shiftPending}
            onClick={handleShiftButton}
            className="w-full min-h-14 rounded-xl text-sm font-semibold gap-2 tp-press"
          >
            {isOnShift ? (
              <>
                <Power className="size-4" strokeWidth={1.75} />
                {shiftPending ? 'Updating shift…' : 'End shift'}
              </>
            ) : (
              <>
                <CheckCircle2 className="size-4" strokeWidth={1.75} />
                {shiftPending ? 'Starting shift…' : 'Start shift'}
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Outdoor Readability */}
      <Card className="rounded-xl border-border">
        <CardContent className="p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="size-9 rounded-lg bg-surface-subtle flex items-center justify-center text-primary shrink-0">
              <Sun className="size-4" strokeWidth={1.75} />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-text">Sunlight contrast boost</p>
              <p className="text-xs text-text-muted">
                Thickens card borders for direct outdoor daylight readability.
              </p>
            </div>
          </div>
          <Switch
            checked={sunlightMode}
            onCheckedChange={setSunlightMode}
            aria-label="Toggle sunlight contrast boost"
          />
        </CardContent>
      </Card>

      {/* Field Guide */}
      <Card className="rounded-xl border-border">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text">
            <BookOpen className="size-4 text-primary" strokeWidth={1.75} />
            Courier field guide
          </div>
          <div className="space-y-2 text-xs leading-relaxed text-text-muted">
            <p>
              <strong className="text-text">Before leaving the hub:</strong> Use{' '}
              <strong className="text-text">Select assigned</strong> on the Stops tab or scan QR
              labels so customers receive live &ldquo;Out for delivery&rdquo; updates.
            </p>
            <p>
              <strong className="text-text">Three-attempt policy:</strong> If a recipient is
              unavailable, report a failure with the exact reason. After 3 failed attempts, the
              parcel automatically returns to the hub.
            </p>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmEndOpen} onOpenChange={setConfirmEndOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-status-warning-ink" strokeWidth={1.75} />
              End shift with active deliveries?
            </DialogTitle>
            <DialogDescription>
              You still have {outForDeliveryCount} parcel
              {outForDeliveryCount === 1 ? '' : 's'} marked Out for Delivery. Complete or report
              them before ending shift if possible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmEndOpen(false)}
              className="min-h-11 rounded-lg"
            >
              Stay on shift
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmEndOpen(false);
                onToggleShift('OFF_SHIFT');
              }}
              className="min-h-11 rounded-lg"
            >
              End shift anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
