import { useEffect, useState } from 'react';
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
import { errorMessage, formatFailureReason, statusLabel } from '@/features/customer-merchant/portal/api';
import { fetchDeliveryHistory, type CourierTask, type DeliveryHistory } from './courierApi';

export function AttemptHistorySheet({
  task,
  token,
  onClose,
}: {
  task: CourierTask | null;
  token: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<DeliveryHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!task) return;
    let active = true;
    setData(null);
    setLoading(true);
    setError('');
    void fetchDeliveryHistory(task.parcel_id, token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((cause) => {
        if (!active) return;
        const msg = errorMessage(cause);
        if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('404')) {
          setError('No delivery attempts have been recorded for this parcel yet.');
        } else {
          setError(msg);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [task, token]);

  return (
    <Dialog open={Boolean(task)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg flex-col overflow-hidden p-0">
        <DialogHeader className="border-b border-border p-4">
          <DialogTitle className="text-base font-semibold">Delivery attempt history</DialogTitle>
          <DialogDescription className="font-mono text-xs tabular-nums text-text-muted">
            {task?.tracking_number} · {task?.delivery_city}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <p className="text-sm text-text-muted">Loading attempt history…</p>
          ) : error ? (
            <p role="alert" className="text-sm text-text-muted">{error}</p>
          ) : !data?.attempts?.length ? (
            <p className="text-sm text-text-muted">No delivery attempts recorded for this parcel.</p>
          ) : (
            <div className="space-y-3">
              {data.attempts.map((attempt, index) => {
                const isSuccess = attempt.outcome === 'SUCCESS';
                const dateStr = attempt.attempted_at ? new Date(attempt.attempted_at).toLocaleString('en-LK') : '';
                const reasonText = formatFailureReason(attempt.failure_reason_code || attempt.reason_code);
                return (
                  <div
                    key={attempt.attempt_id || attempt.id || index}
                    className="space-y-2 rounded-md border border-border bg-surface-subtle p-3.5 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold tabular-nums text-text">
                        Attempt {attempt.attempt_number} of 3
                      </span>
                      <Badge variant={isSuccess ? 'success' : 'warning'}>
                        {isSuccess ? 'Delivered' : 'Attempt failed'}
                      </Badge>
                    </div>
                    {reasonText && (
                      <p className="text-xs text-text">
                        <span className="font-medium">Reason: </span>
                        <span className="text-text-muted">{reasonText}</span>
                      </p>
                    )}
                    {attempt.notes && (
                      <p className="text-xs text-text">
                        <span className="font-medium">Notes: </span>
                        <span className="text-text-muted">{attempt.notes}</span>
                      </p>
                    )}
                    {attempt.received_by_name && (
                      <p className="text-xs text-text">
                        <span className="font-medium">Received by: </span>
                        <span className="text-text-muted">{attempt.received_by_name}</span>
                      </p>
                    )}
                    {attempt.proof_type && (
                      <p className="text-xs text-text">
                        <span className="font-medium">Proof type: </span>
                        <span className="text-text-muted">{statusLabel(attempt.proof_type)}</span>
                      </p>
                    )}
                    {attempt.proof_attachment_url && (
                      <div className="relative aspect-video w-48 overflow-hidden rounded-md border border-border bg-chrome">
                        <img
                          src={attempt.proof_attachment_url}
                          alt="Proof of delivery"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    {dateStr && (
                      <p className="border-t border-border pt-1.5 font-mono text-xs tabular-nums text-text-muted">
                        {dateStr}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-border bg-surface-subtle p-3">
          <Button type="button" variant="outline" className="min-h-12 w-full sm:w-auto" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
