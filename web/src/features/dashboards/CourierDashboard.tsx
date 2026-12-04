import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Play, X } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { errorMessage } from '@/features/customer-merchant/portal/api';
import { Button } from '@/shared/components/ui/button';
import {
  type CourierTask,
  useCourierManifest,
  useCourierShift,
  useStartBatchRun,
  useStartRun,
  useToggleShift,
} from '@/features/courier/courierApi';
import { useCourierStore } from '@/features/courier/courierStore';
import {
  flushOfflineQueue,
  listOfflineActions,
  type OfflinePodItem,
} from '@/features/courier/offlineQueue';
import { CourierShell } from '@/features/courier/CourierShell';
import { StopsTab } from '@/features/courier/StopsTab';
import { QrScannerTab } from '@/features/courier/QrScannerTab';
import { ActivityTab } from '@/features/courier/ActivityTab';
import { ShiftTab } from '@/features/courier/ShiftTab';
import { PodDeliverySheet } from '@/features/courier/PodDeliverySheet';
import { ReportFailureSheet } from '@/features/courier/ReportFailureSheet';
import { AttemptHistorySheet } from '@/features/courier/AttemptHistorySheet';

export function CourierDashboard() {
  const { accessToken } = useAuth();
  const {
    activeTab,
    setActiveTab,
    sunlightMode,
    todayActivity,
    markActivitySynced,
  } = useCourierStore();

  const shiftQuery = useCourierShift(accessToken);
  const manifestQuery = useCourierManifest(accessToken);
  const toggleShift = useToggleShift(accessToken);
  const startRun = useStartRun(accessToken);
  const startBatchRun = useStartBatchRun(accessToken);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pendingParcelId, setPendingParcelId] = useState<string | null>(null);
  const [proofTask, setProofTask] = useState<CourierTask | null>(null);
  const [failureTask, setFailureTask] = useState<CourierTask | null>(null);
  const [historyTask, setHistoryTask] = useState<CourierTask | null>(null);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflinePodItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  const [bannerNotice, setBannerNotice] = useState<{
    kind: 'success' | 'error';
    title: string;
    detail?: string;
  } | null>(null);

  const tasks = manifestQuery.data ?? [];
  const shiftStatus = shiftQuery.data ?? 'OFF_SHIFT';

  const refreshOfflineQueue = useCallback(async () => {
    try {
      const items = await listOfflineActions();
      setOfflineQueue(items);
    } catch {
      setOfflineQueue([]);
    }
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (!accessToken || (typeof navigator !== 'undefined' && !navigator.onLine) || isSyncing) return;
    setIsSyncing(true);
    try {
      const result = await flushOfflineQueue(accessToken, (syncedItem) => {
        markActivitySynced(syncedItem.id);
      });
      await refreshOfflineQueue();
      if (result.synced > 0) {
        await manifestQuery.refetch();
        setBannerNotice({
          kind: 'success',
          title: `Synced ${result.synced} offline ${result.synced === 1 ? 'record' : 'records'}`,
          detail:
            result.remaining > 0
              ? `${result.remaining} still waiting for connection.`
              : 'All offline proofs are now uploaded.',
        });
      }
    } finally {
      setIsSyncing(false);
    }
  }, [accessToken, isSyncing, manifestQuery, markActivitySynced, refreshOfflineQueue]);

  useEffect(() => {
    void refreshOfflineQueue();
  }, [refreshOfflineQueue]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void handleSyncNow();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncNow]);

  useEffect(() => {
    setSelectedIds((prev) =>
      prev.filter((id) =>
        tasks.some((t) => t.parcel_id === id && t.current_status === 'ASSIGNED')
      )
    );
  }, [tasks]);

  const handleToggleShift = async (target: 'ON_SHIFT' | 'OFF_SHIFT') => {
    setBannerNotice(null);
    try {
      await toggleShift.mutateAsync(target);
      setBannerNotice({
        kind: 'success',
        title: target === 'ON_SHIFT' ? 'You are now on shift' : 'Shift ended',
        detail:
          target === 'ON_SHIFT'
            ? 'Dispatchers can now assign parcels to your route.'
            : 'You are now marked off shift.',
      });
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        title: 'Could not update shift',
        detail: errorMessage(err),
      });
    }
  };

  const handleStartRun = async (parcelId: string) => {
    setBannerNotice(null);
    setPendingParcelId(parcelId);
    const task = tasks.find((t) => t.parcel_id === parcelId);
    try {
      await startRun.mutateAsync(parcelId);
      setBannerNotice({
        kind: 'success',
        title: 'Delivery started',
        detail: task
          ? `${task.tracking_number} is now out for delivery.`
          : 'Parcel is now out for delivery.',
      });
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        title: 'Could not start delivery',
        detail: errorMessage(err),
      });
    } finally {
      setPendingParcelId(null);
    }
  };

  const handleStartBatch = async () => {
    if (selectedIds.length === 0) return;
    setBannerNotice(null);
    try {
      const count = selectedIds.length;
      await startBatchRun.mutateAsync(selectedIds);
      setSelectedIds([]);
      setBannerNotice({
        kind: 'success',
        title: `Started ${count} ${count === 1 ? 'delivery' : 'deliveries'}`,
        detail: 'Selected parcels are now marked out for delivery.',
      });
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        title: 'Batch start failed',
        detail: errorMessage(err),
      });
    }
  };

  const outForDeliveryCount = tasks.filter(
    (t) => t.current_status === 'OUT_FOR_DELIVERY'
  ).length;

  const floatingBar =
    activeTab === 'stops' && selectedIds.length > 0 ? (
      <div className="rounded-2xl border border-chrome-line bg-chrome text-chrome-foreground shadow-lg px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold tabular-nums">
            {selectedIds.length} stop{selectedIds.length === 1 ? '' : 's'} selected
          </p>
          <p className="text-xs text-chrome-muted truncate">
            Start selected deliveries together
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelectedIds([])}
            className="min-h-11 px-3 text-chrome-muted hover:bg-chrome-hover hover:text-chrome-foreground"
          >
            Clear
          </Button>
          <Button
            type="button"
            disabled={startBatchRun.isPending}
            onClick={() => void handleStartBatch()}
            className="min-h-11 px-4 rounded-xl font-semibold gap-1.5 tp-press"
          >
            <Play className="size-4" strokeWidth={1.75} />
            {startBatchRun.isPending ? 'Starting…' : `Start (${selectedIds.length})`}
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <CourierShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      shift={shiftStatus}
      stopCount={tasks.length}
      isOnline={isOnline}
      pendingSyncCount={offlineQueue.length}
      isSyncing={isSyncing}
      onSyncNow={() => void handleSyncNow()}
      sunlightMode={sunlightMode}
      floatingBar={floatingBar}
    >
      {bannerNotice && (
        <div
          data-testid={
            bannerNotice.kind === 'success' ? 'delivery-success-alert' : 'courier-error-alert'
          }
          className={`mb-4 rounded-xl border p-3.5 flex items-start justify-between gap-3 tp-fade-up ${
            bannerNotice.kind === 'success'
              ? 'border-status-success-border bg-status-success-bg'
              : 'border-status-error-border bg-status-error-bg'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2
              className={`size-4 shrink-0 mt-0.5 ${
                bannerNotice.kind === 'success'
                  ? 'text-status-success-ink'
                  : 'text-status-error-ink'
              }`}
              strokeWidth={1.75}
            />
            <div className="min-w-0">
              <p
                className={`text-sm font-semibold ${
                  bannerNotice.kind === 'success'
                    ? 'text-status-success-ink'
                    : 'text-status-error-ink'
                }`}
              >
                {bannerNotice.title}
              </p>
              {bannerNotice.detail && (
                <p className="text-xs text-text-muted mt-0.5">{bannerNotice.detail}</p>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setBannerNotice(null)}
            className="size-8 shrink-0 text-text-muted hover:text-text"
            aria-label="Dismiss notification"
          >
            <X className="size-4" />
          </Button>
        </div>
      )}

      {manifestQuery.isError && (
        <div className="mb-4 rounded-xl border border-status-error-border bg-status-error-bg p-3.5 flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-status-error-ink">
            Failed to load your stops: {errorMessage(manifestQuery.error)}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void manifestQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      )}

      {activeTab === 'stops' && (
        <StopsTab
          tasks={tasks}
          loading={manifestQuery.isLoading}
          shiftStatus={shiftStatus}
          onStartShift={() => void handleToggleShift('ON_SHIFT')}
          shiftPending={toggleShift.isPending}
          selectedIds={selectedIds}
          onToggleSelect={(id) =>
            setSelectedIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            )
          }
          onSelectAllAssigned={(ids) => setSelectedIds(ids)}
          onClearSelection={() => setSelectedIds([])}
          onStartRun={(id) => void handleStartRun(id)}
          onOpenProof={(task) => setProofTask(task)}
          onOpenFailure={(task) => setFailureTask(task)}
          onOpenHistory={(task) => setHistoryTask(task)}
          onOpenScanner={() => setActiveTab('scan')}
          pendingParcelId={pendingParcelId}
        />
      )}

      {activeTab === 'scan' && (
        <QrScannerTab
          tasks={tasks}
          onStartRun={(id) => void handleStartRun(id)}
          onOpenProof={(task) => setProofTask(task)}
          onOpenFailure={(task) => setFailureTask(task)}
          pendingParcelId={pendingParcelId}
        />
      )}

      {activeTab === 'activity' && (
        <ActivityTab
          offlineQueue={offlineQueue}
          activity={todayActivity}
          isOnline={isOnline}
          isSyncing={isSyncing}
          onSyncNow={() => void handleSyncNow()}
        />
      )}

      {activeTab === 'shift' && (
        <ShiftTab
          shiftStatus={shiftStatus}
          activeStopCount={tasks.length}
          outForDeliveryCount={outForDeliveryCount}
          activity={todayActivity}
          onToggleShift={(target) => void handleToggleShift(target)}
          shiftPending={toggleShift.isPending}
        />
      )}

      {proofTask && (
        <PodDeliverySheet
          task={proofTask}
          token={accessToken}
          isOnline={isOnline}
          onClose={() => setProofTask(null)}
          onSuccess={(message, offlineQueued) => {
            setProofTask(null);
            void refreshOfflineQueue();
            void manifestQuery.refetch();
            setBannerNotice({
              kind: 'success',
              title: offlineQueued ? 'Delivery saved offline' : 'Delivery completed',
              detail: message,
            });
          }}
        />
      )}

      {failureTask && (
        <ReportFailureSheet
          task={failureTask}
          token={accessToken}
          isOnline={isOnline}
          onClose={() => setFailureTask(null)}
          onSuccess={(message, offlineQueued) => {
            setFailureTask(null);
            void refreshOfflineQueue();
            void manifestQuery.refetch();
            setBannerNotice({
              kind: 'success',
              title: offlineQueued ? 'Failure report saved offline' : 'Attempt failure recorded',
              detail: message,
            });
          }}
        />
      )}

      {historyTask && (
        <AttemptHistorySheet
          task={historyTask}
          token={accessToken}
          onClose={() => setHistoryTask(null)}
        />
      )}
    </CourierShell>
  );
}
