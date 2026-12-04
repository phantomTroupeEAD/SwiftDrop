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
          Your shift
        </h1>
        <p className="text-sm text-text-muted">
          Go on shift to get stops, or turn on outdoor mode for bright sunlight
        </p>
      </div>

      {/* Primary Shift Control */}
      <Card className="rounded-2xl border-border">
        <CardContent className="p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-display text-base font-semibold text-text">Work status</p>
              <p className="text-xs text-text-muted">
                {isOnShift
                  ? 'You are on shift and can receive new stops'
                  : 'Start your shift when you are ready to deliver'}
              </p>
            </div>
            <Badge variant={isOnShift ? 'success' : 'neutral'}>
              {isOnShift ? 'On shift' : 'Off shift'}
            </Badge>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-border-subtle py-4">
            <div>
              <p className="text-xs text-text-subtle">Stops left</p>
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
              <p className="text-xs text-text-subtle">Couldn&apos;t deliver</p>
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
                <Power className="size-4" strokeWidth={1.5} />
                {shiftPending ? 'Ending shift' : 'End shift'}
              </>
            ) : (
              <>
                <CheckCircle2 className="size-4" strokeWidth={1.5} />
                {shiftPending ? 'Starting shift' : 'Start shift'}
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
              <Sun className="size-4" strokeWidth={1.5} />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-text">Outdoor bright mode</p>
              <p className="text-xs text-text-muted">
                Makes card borders darker so stops are easier to read in sunlight
              </p>
            </div>
          </div>
          <Switch
            checked={sunlightMode}
            onCheckedChange={setSunlightMode}
            aria-label="Toggle outdoor bright mode"
          />
        </CardContent>
      </Card>

      {/* Field Guide */}
      <Card className="rounded-xl border-border">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text">
            <BookOpen className="size-4 text-primary" strokeWidth={1.5} />
            Quick help
          </div>
          <div className="space-y-2 text-xs leading-relaxed text-text-muted">
            <p>
              <strong className="text-text">Leaving the hub:</strong> Tap{' '}
              <strong className="text-text">Select all</strong> on Stops or scan labels so
              customers know their parcel is on the way.
            </p>
            <p>
              <strong className="text-text">Nobody home:</strong> Tap{' '}
              <strong className="text-text">Can&apos;t deliver</strong> and pick the reason. After 3
              tries, the parcel goes back to the hub.
            </p>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmEndOpen} onOpenChange={setConfirmEndOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-status-warning-ink" strokeWidth={1.5} />
              End shift with active stops?
            </DialogTitle>
            <DialogDescription>
              You still have {outForDeliveryCount}{' '}
              {outForDeliveryCount === 1 ? 'parcel' : 'parcels'} out for delivery. Finish or
              report them before ending your shift if you can.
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
