import {
  CheckCircle2,
  CloudOff,
  History,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { formatFailureReason } from '@/features/customer-merchant/portal/api';
import type { CourierActivityItem } from './courierStore';
import type { OfflinePodItem } from './offlineQueue';

interface ActivityTabProps {
  offlineQueue: OfflinePodItem[];
  activity: CourierActivityItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onSyncNow: () => void;
}

export function ActivityTab({
  offlineQueue,
  activity,
  isOnline,
  isSyncing,
  onSyncNow,
}: ActivityTabProps) {
  return (
    <div className="space-y-6 max-w-xl mx-auto tp-fade-up">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-text">
          History
        </h1>
        <p className="text-sm text-text-muted">
          Saved offline items and deliveries completed today
        </p>
      </div>

      {/* Offline sync queue */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xs font-medium text-text-subtle flex items-center gap-1.5">
            <CloudOff className="size-4" strokeWidth={1.5} />
            Saved offline
          </h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!isOnline || isSyncing || offlineQueue.length === 0}
            onClick={onSyncNow}
            className="h-8 px-2.5 text-xs font-medium gap-1.5 tp-press"
          >
            <RefreshCw className={`size-4 ${isSyncing ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            {isSyncing ? 'Syncing' : 'Sync now'}
          </Button>
        </div>

        <Card className="rounded-xl border-border">
          <CardContent className="p-4">
            {offlineQueue.length === 0 ? (
              <p className="text-sm text-text-muted">Everything is uploaded</p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {offlineQueue.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium font-mono tabular-nums text-text truncate">
                        {item.trackingNumber}
                      </p>
                      <p className="text-xs text-text-muted">
                        {item.type === 'failed'
                          ? `Could not deliver (${formatFailureReason(item.failureReasonCode ?? 'OTHER')})`
                          : `Delivered to ${item.receivedByName ?? 'recipient'}`}
                      </p>
                    </div>
                    <Badge variant="warning" className="shrink-0">
                      Waiting
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Today's activity log */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-medium text-text-subtle flex items-center gap-1.5">
          <History className="size-4" strokeWidth={1.5} />
          Completed today
        </h2>

        <Card className="rounded-xl border-border">
          <CardContent className="p-4">
            {activity.length === 0 ? (
              <div className="py-6 text-center space-y-1">
                <p className="text-sm font-medium text-text">No deliveries finished yet</p>
                <p className="text-xs text-text-muted">
                  Stops you complete or report today will appear here
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {activity.map((item) => {
                  const isDelivered = item.outcome === 'DELIVERED';
                  return (
                    <div
                      key={item.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 shrink-0">
                          {isDelivered ? (
                            <CheckCircle2
                              className="size-4 text-status-success-ink"
                              strokeWidth={1.5}
                            />
                          ) : (
                            <XCircle className="size-4 text-status-error-ink" strokeWidth={1.5} />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-text truncate">
                            {item.recipientName}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 font-mono text-xs tabular-nums text-text-subtle">
                            <span>{item.trackingNumber}</span>
                            <span>
                              {new Date(item.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-xs text-text-muted">
                            {isDelivered
                              ? `Delivered with ${item.proofType === 'SIGNATURE' ? 'signature' : 'photo'} in ${item.city}`
                              : `Could not deliver (${formatFailureReason(item.reasonCode ?? 'OTHER')}) in ${item.city}`}
                          </p>
                        </div>
                      </div>
                      {item.offlinePending && (
                        <Badge variant="warning" className="shrink-0">
                          Saved offline
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
