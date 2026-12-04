import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { queryClient } from '@/app/providers/QueryProvider';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { errorMessage, formatFailureReason, portalRequest, statusLabel } from '@/features/customer-merchant/portal/api';
import { FAILURE_REASONS, type CourierTask } from './courierApi';
import { useCourierStore } from './courierStore';
import { enqueueOfflineAction } from './offlineQueue';

export function ReportFailureSheet({
  task,
  token,
  isOnline,
  onClose,
  onSuccess,
}: {
  task: CourierTask | null;
  token: string | null;
  isOnline: boolean;
  onClose: () => void;
  onSuccess: (message: string, offlineQueued?: boolean) => void;
}) {
  const logActivity = useCourierStore((s) => s.logActivity);
  const [reason, setReason] = useState<string>(FAILURE_REASONS[0]);
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!task) {
      setReason(FAILURE_REASONS[0]);
      setNotes('');
      setError('');
    }
  }, [task]);

  const nextAttempt = (task?.attempt_count ?? 0) + 1;
  const isFinalAttempt = nextAttempt >= 3;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!task || pending) return;
    setError('');

    const cleanNotes = notes.trim();
    if (reason === 'OTHER' && cleanNotes.length < 15) {
      setError('Reason "Other" requires a detailed explanation of at least 15 characters.');
      return;
    }

    setPending(true);
    const actionId = `fail_${task.parcel_id}_${Date.now()}`;

    try {
      if (!isOnline) {
        await enqueueOfflineAction({
          id: actionId,
          parcelId: task.parcel_id,
          trackingNumber: task.tracking_number,
          type: 'failed',
          idempotencyKey: crypto.randomUUID(),
          failureReasonCode: reason,
          notes: cleanNotes,
          createdAt: new Date().toISOString(),
        });
        logActivity({
          id: actionId,
          parcelId: task.parcel_id,
          trackingNumber: task.tracking_number,
          recipientName: task.recipient_name,
          city: task.delivery_city,
          outcome: 'FAILED',
          reasonCode: reason,
          timestamp: new Date().toISOString(),
          offlinePending: true,
        });
        onSuccess(`Saved offline failed attempt for ${task.tracking_number}.`, true);
        return;
      }

      const res = await portalRequest<{ parcel_status: string; attempt_number: number; is_terminal: boolean }>(
        `/deliveries/${encodeURIComponent(task.parcel_id)}/failed`,
        {
          method: 'POST',
          token,
          body: { failure_reason_code: reason, notes: cleanNotes },
        },
      );

      logActivity({
        id: actionId,
        parcelId: task.parcel_id,
        trackingNumber: task.tracking_number,
        recipientName: task.recipient_name,
        city: task.delivery_city,
        outcome: 'FAILED',
        reasonCode: reason,
        timestamp: new Date().toISOString(),
      });
      void queryClient.invalidateQueries({ queryKey: ['courier-manifest'] });
      onSuccess(
        res.is_terminal
          ? `${task.tracking_number} marked as returned to hub after 3 attempts.`
          : `Failed attempt #${res.attempt_number} logged for ${task.tracking_number}.`,
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="flex max-h-[92dvh] w-full flex-col overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="border-b border-border px-4 py-3.5 pr-12">
          <div className="flex items-center gap-2">
            <DialogTitle className="text-base font-semibold">Report failed attempt</DialogTitle>
            {!isOnline && <Badge variant="warning">Offline mode</Badge>}
          </div>
          <DialogDescription className="font-mono text-xs tabular-nums text-text-muted">
            {task?.tracking_number} · Attempt {nextAttempt} of 3
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {isFinalAttempt && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-md border border-status-warning-border bg-status-warning-bg p-3 text-xs font-medium text-status-warning-ink"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  This is attempt 3 of 3. Saving will mark this parcel as <strong>Returned to hub</strong>.
                </span>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-semibold text-text">Select reason</p>
              <div className="grid gap-2" role="radiogroup" aria-label="Failure reason">
                {FAILURE_REASONS.map((code) => {
                  const selected = reason === code;
                  const label = formatFailureReason(code) || statusLabel(code);
                  return (
                    <Button
                      key={code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      variant={selected ? 'default' : 'outline'}
                      onClick={() => setReason(code)}
                      className="min-h-12 w-full justify-start border-border-strong px-3.5 text-left text-sm font-medium"
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="failure-notes" className="text-sm font-semibold text-text">
                Notes {reason === 'OTHER' ? '(required, min 15 chars)' : '(optional)'}
              </Label>
              <Input
                id="failure-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add doorstep details (e.g. called twice, gate locked)…"
                className="min-h-12 bg-surface"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm text-status-error-ink"
              >
                {error}
              </p>
            )}
          </div>

          <div className="flex gap-2 border-t border-border bg-surface-subtle p-4">
            <Button type="button" variant="outline" className="min-h-12 flex-1" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-12 flex-1 font-semibold" disabled={pending}>
              {pending ? 'Saving…' : isOnline ? 'Save failed attempt' : 'Save offline'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
