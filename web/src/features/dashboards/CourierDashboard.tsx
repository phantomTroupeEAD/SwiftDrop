import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Navigation,
  PenTool,
  Phone,
  Play,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { PortalHeader } from '@/features/customer-merchant/portal/PortalLayout';
import { portalRequest, errorMessage, statusLabel } from '@/features/customer-merchant/portal/api';
import { googleMapsPinUrl, googleMapsQueryUrl, hasCoordinates } from '@/shared/lib/google-maps';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardHeader, CardContent } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/shared/components/ui/tabs';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog';

type Task = {
  parcel_id: string;
  tracking_number: string;
  current_status: string;
  recipient_name: string;
  recipient_phone: string;
  delivery_street: string;
  delivery_city: string;
  delivery_postal_code?: string;
  delivery_latitude?: number;
  delivery_longitude?: number;
  fallback_latitude?: number;
  fallback_longitude?: number;
  handling_instructions?: string;
  attempt_count?: number;
};

const reasons = [
  'RECIPIENT_UNAVAILABLE',
  'CUSTOMER_REQUESTED_RESCHEDULE',
  'ACCESS_RESTRICTED',
  'INVALID_ADDRESS',
  'REFUSED_BY_RECIPIENT',
  'DAMAGED_IN_TRANSIT',
  'OTHER',
];

type DeliveryNotice = {
  title: string;
  description: string;
  trackingNumber?: string;
};

type AttemptRecord = {
  attempt_id?: string;
  id?: string;
  attempt_number: number;
  outcome: string;
  failure_reason_code?: string;
  reason_code?: string;
  notes?: string;
  proof_type?: string;
  proof_attachment_url?: string;
  received_by_name?: string;
  attempted_at: string;
};

type DeliveryHistory = {
  parcel_id: string;
  current_status: string;
  attempt_count: number;
  attempts: AttemptRecord[];
};

export function CourierDashboard() {
  const { accessToken } = useAuth();
  const [tasks, setTasks] = useState<Task[]>();
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [deliveryNotice, setDeliveryNotice] = useState<DeliveryNotice | null>(null);
  const [shift, setShift] = useState('');
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [panel, setPanel] = useState<{ id: string; type: 'proof' | 'failure' }>();
  const [failureReason, setFailureReason] = useState<string>(reasons[0]);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const proof = useRef<{ file: File; id: string; url: string; key: string }>();

  // Proof mode: PHOTO or SIGNATURE
  const [proofMode, setProofMode] = useState<'PHOTO' | 'SIGNATURE'>('PHOTO');

  // Live Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<File | null>(null);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Signature state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawing = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [signatureData, setSignatureData] = useState('');
  const svgPathData = useRef('');

  // Delivery attempt history modal state
  const [historyTask, setHistoryTask] = useState<Task | null>(null);
  const [historyData, setHistoryData] = useState<DeliveryHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  async function openHistoryModal(task: Task) {
    setHistoryTask(task);
    setHistoryData(null);
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const res = await portalRequest<DeliveryHistory>('/deliveries/parcels/' + encodeURIComponent(task.parcel_id), {
        token: accessToken,
      });
      setHistoryData(res);
    } catch (cause) {
      const msg = errorMessage(cause);
      if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('404')) {
        setHistoryError('No delivery attempts have been recorded for this parcel yet.');
      } else {
        setHistoryError(msg);
      }
    } finally {
      setHistoryLoading(false);
    }
  }

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Ensure stream is bound to video element as soon as it mounts
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      const video = videoRef.current;
      video.srcObject = streamRef.current;
      video.onloadedmetadata = () => {
        void video.play().catch(() => {});
      };
      void video.play().catch(() => {});
    }
  }, [cameraActive]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError('Camera access unavailable. You can upload an image file instead.');
    }
  }

  function captureSnapshot(parcelId: string) {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      blob => {
        if (blob) {
          const file = new File([blob], `proof_${parcelId}_${Date.now()}.jpg`, { type: 'image/jpeg' });
          const previewUrl = URL.createObjectURL(blob);
          setCapturedPhoto(file);
          setCapturedPhotoUrl(previewUrl);
          stopCamera();
        }
      },
      'image/jpeg',
      0.85,
    );
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    svgPathData.current = '';
    setSignatureData('');
    setHasSignature(false);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'currentColor';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawing.current = true;
    svgPathData.current += ` M ${x} ${y}`;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(x, y);
    ctx.stroke();
    svgPathData.current += ` L ${x} ${y}`;
  }

  function handlePointerUp() {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (svgPathData.current.length > 25) {
      const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}"><path d="${svgPathData.current.trim()}" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      const b64 = 'data:image/svg+xml;base64,' + btoa(svgStr);
      setSignatureData(b64);
      setHasSignature(true);
    }
  }

  function closePanel() {
    stopCamera();
    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
      setCapturedPhotoUrl('');
    }
    setCapturedPhoto(null);
    clearSignature();
    setProofMode('PHOTO');
    setFailureReason(reasons[0]);
    setPanel(undefined);
  }

  useEffect(() => {
    const controller = new AbortController();
    void portalRequest<{ new_status?: string }>('/courier/shift', { token: accessToken, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted && result?.new_status) {
          setShift(result.new_status);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setShift(prev => prev || 'OFF_SHIFT');
        }
      });
    return () => controller.abort();
  }, [accessToken]);

  useEffect(() => {
    const controller = new AbortController();
    void portalRequest<Task[] | null>('/courier/parcels', { token: accessToken, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          setTasks(result ?? []);
          setLoadError('');
        }
      })
      .catch(cause => {
        if (!controller.signal.aborted) setLoadError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [accessToken, revision]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setActionError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  function updated(message: string) {
    setNotice(message);
    closePanel();
    setSelected([]);
    setRevision(value => value + 1);
  }

  function submitAttempt(event: FormEvent<HTMLFormElement>, task: Task, type: 'proof' | 'failure') {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const path = '/deliveries/' + encodeURIComponent(task.parcel_id);
    void run(async () => {
      if (type === 'failure') {
        const reason = String(fields.get('reason') || failureReason || '');
        const notes = String(fields.get('notes') || '').trim();
        if (reason === 'OTHER' && notes.length < 15) {
          setActionError('Reason OTHER requires a detailed explanation of at least 15 characters.');
          return;
        }

        const res = await portalRequest<{ parcel_status: string; attempt_number: number; is_terminal: boolean }>(
          path + '/failed',
          {
            method: 'POST',
            token: accessToken,
            body: { failure_reason_code: reason, notes },
          },
        );
        setDeliveryNotice({
          title: res.is_terminal ? 'Parcel marked as returned to hub' : 'Failed attempt recorded',
          description: `Attempt #${res.attempt_number} logged (${statusLabel(reason)}). Current status: ${statusLabel(res.parcel_status)}.`,
          trackingNumber: task.tracking_number,
        });
        updated(`Delivery attempt recorded for ${task.tracking_number}.`);
        return;
      }

      const name = String(fields.get('name') ?? '').trim();
      if (!name || name.length < 2) {
        setActionError('Please provide the recipient name (at least 2 characters).');
        return;
      }

      if (proofMode === 'PHOTO') {
        const file = capturedPhoto || fields.get('photo');
        if (!(file instanceof File) || !file.size) {
          setActionError('Please capture a live photo or select an image file as proof of delivery.');
          return;
        }

        if (proof.current?.file !== file || proof.current.id !== task.parcel_id) {
          const payload = new FormData();
          payload.set('file', file);
          const uploaded = await portalRequest<{ photo_url: string }>(path + '/proof-photo', {
            method: 'POST',
            token: accessToken,
            body: payload,
          });
          proof.current = { file, id: task.parcel_id, url: uploaded.photo_url, key: crypto.randomUUID() };
        }

        await portalRequest(path + '/complete', {
          method: 'POST',
          token: accessToken,
          idempotencyKey: proof.current.key,
          body: { proof_type: 'PHOTO', proof_url: proof.current.url, received_by_name: name },
        });
        proof.current = undefined;
      } else {
        if (!hasSignature || signatureData.length < 50) {
          setActionError('Please have the recipient draw their signature in the box below.');
          return;
        }

        await portalRequest(path + '/complete', {
          method: 'POST',
          token: accessToken,
          idempotencyKey: crypto.randomUUID(),
          body: { proof_type: 'SIGNATURE', signature_data: signatureData, received_by_name: name },
        });
      }

      setDeliveryNotice({
        title: 'Delivery confirmed successfully',
        description: `Parcel handed over to ${name} with verified ${proofMode === 'PHOTO' ? 'photo' : 'signature'} proof.`,
        trackingNumber: task.tracking_number,
      });
      updated(`Delivery completed for ${task.tracking_number}.`);
    });
  }

  const batchIds = (tasks ?? [])
    .filter(task => task.current_status === 'ASSIGNED' && selected.includes(task.parcel_id))
    .map(task => task.parcel_id);

  const activeOutForDelivery = (tasks ?? []).find(t => t.current_status === 'OUT_FOR_DELIVERY');
  const shiftBadgeVariant =
    shift === 'ON_SHIFT' || shift === 'ON_DUTY'
      ? 'success'
      : shift === 'ON_BREAK'
        ? 'warning'
        : 'neutral';

  return (
    <div data-role="COURIER" className="flex min-h-screen flex-col bg-canvas text-text">
      <PortalHeader profile="courier" />

      {/* Sticky Shift Status Bar */}
      <div className="sticky top-0 z-20 border-b border-border-strong bg-surface">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Badge variant={shiftBadgeVariant} className="font-semibold">
              {shift ? statusLabel(shift) : 'Loading shift…'}
            </Badge>
            <Badge variant={isOnline ? 'neutral' : 'warning'} className="font-mono text-xs tabular-nums">
              {isOnline ? <Wifi className="h-3 w-3" aria-hidden="true" /> : <WifiOff className="h-3 w-3" aria-hidden="true" />}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </Badge>
            <span className="font-mono text-xs font-semibold tabular-nums text-text-muted">
              {tasks ? `${tasks.length} stops` : '—'}
            </span>
          </div>
          {shift !== '' && (
            <Button
              variant={shift === 'ON_SHIFT' ? 'outline' : 'default'}
              className="min-h-12 px-4 font-semibold"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  const target = shift === 'ON_SHIFT' ? 'OFF_SHIFT' : 'ON_SHIFT';
                  const result = await portalRequest<{ new_status: string }>('/courier/shift', {
                    method: 'POST',
                    token: accessToken,
                    body: { target_status: target },
                  });
                  setShift(result.new_status);
                })
              }
            >
              {shift === 'ON_SHIFT' ? 'End shift' : 'Start shift'}
            </Button>
          )}
        </div>
      </div>

      {/* Main Mobile-First Field Workspace */}
      <main id="main-content" className="mx-auto w-full max-w-lg flex-1 space-y-4 px-4 py-4 pb-24">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 id="courier-title" className="font-display text-2xl font-semibold tracking-tight text-text">
              Delivery tasks
            </h1>
            <p className="text-sm text-text-muted">High-contrast field manifest</p>
          </div>
          <Button
            variant="outline"
            className="min-h-12"
            disabled={pending}
            onClick={() => setRevision(value => value + 1)}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh tasks
          </Button>
        </div>

        {deliveryNotice && (
          <Card className="border-status-success-border bg-status-success-bg p-4" data-testid="delivery-success-alert">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-status-success-ink" aria-hidden="true" />
                <div>
                  <h3 className="font-semibold text-status-success-ink">{deliveryNotice.title}</h3>
                  <p className="text-sm text-text">{deliveryNotice.description}</p>
                  {deliveryNotice.trackingNumber && (
                    <p className="mt-1 font-mono text-xs tabular-nums text-text-muted">
                      Tracking: {deliveryNotice.trackingNumber}
                    </p>
                  )}
                </div>
              </div>
              <Button variant="ghost" size="sm" className="min-h-10" onClick={() => setDeliveryNotice(null)}>
                Dismiss
              </Button>
            </div>
          </Card>
        )}

        {notice && !deliveryNotice && (
          <div
            role="status"
            className="rounded-md border border-status-success-border bg-status-success-bg px-3.5 py-2.5 text-sm font-medium text-status-success-ink"
          >
            {notice}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm font-medium text-status-error-ink"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
        )}

        {loadError ? (
          <div
            role="alert"
            className="rounded-md border border-status-error-border bg-status-error-bg px-4 py-3 text-sm font-medium text-status-error-ink"
          >
            {loadError}
          </div>
        ) : !tasks ? (
          <p role="status" className="py-6 text-center text-sm text-text-muted">
            Loading deliveries…
          </p>
        ) : (
          !tasks.length && (
            <Card className="border-border-strong bg-surface">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                <EmptyStateVector variant="no-parcels" />
                <div className="space-y-1">
                  <p className="text-base font-semibold text-text">No deliveries are assigned to you.</p>
                  <p className="text-sm text-text-muted">
                    Ensure your shift is active to receive new dispatch assignments.
                  </p>
                </div>
              </CardContent>
            </Card>
          )
        )}

        {tasks?.map(task => {
          const active = panel?.id === task.parcel_id ? panel.type : undefined;
          const path = encodeURIComponent(task.parcel_id);
          const address = [task.delivery_street, task.delivery_city, task.delivery_postal_code]
            .filter(Boolean)
            .join(', ');
          const hasExactPin = hasCoordinates(task.delivery_latitude, task.delivery_longitude);
          const hasFallbackPin = hasCoordinates(task.fallback_latitude, task.fallback_longitude);

          return (
            <Card key={task.parcel_id} data-testid="courier-task" className="border-border-strong bg-surface">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                <h2 className="break-all font-mono text-base font-semibold tabular-nums text-text">
                  {task.tracking_number}
                </h2>
                <Badge variant="active" className="capitalize">
                  {statusLabel(task.current_status)}
                </Badge>
              </CardHeader>

              <CardContent className="space-y-3.5">
                <div className="space-y-1">
                  <p className="text-base font-semibold text-text">{task.recipient_name}</p>
                  <p className="text-sm leading-snug text-text">{address}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {hasExactPin ? (
                      <Badge variant="success">Exact pin</Badge>
                    ) : hasFallbackPin ? (
                      <Badge variant="neutral">Town area</Badge>
                    ) : null}
                    {task.handling_instructions && (
                      <Badge variant="warning" className="normal-case tracking-normal">
                        {task.handling_instructions}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Call & Navigation Row (>=48px touch targets) */}
                <div className="flex flex-wrap gap-2">
                  {task.recipient_phone && (
                    <Button asChild variant="outline" className="min-h-12 flex-1 border-border-strong font-semibold">
                      <a href={'tel:' + task.recipient_phone}>
                        <Phone className="h-4 w-4" aria-hidden="true" />
                        Call recipient
                      </a>
                    </Button>
                  )}
                  {hasExactPin ? (
                    <Button asChild variant="outline" className="min-h-12 flex-1 border-border-strong font-semibold">
                      <a
                        href={googleMapsPinUrl(task.delivery_latitude!, task.delivery_longitude!)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Directions (Exact pin) for ${task.tracking_number}`}
                      >
                        <Navigation className="h-4 w-4" aria-hidden="true" />
                        Directions (Exact pin)
                      </a>
                    </Button>
                  ) : (
                    <>
                      {address && (
                        <Button asChild variant="outline" className="min-h-12 flex-1 border-border-strong font-semibold">
                          <a
                            href={googleMapsQueryUrl(address)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Directions (Address) for ${task.tracking_number}`}
                          >
                            <Navigation className="h-4 w-4" aria-hidden="true" />
                            Directions (Address)
                          </a>
                        </Button>
                      )}
                      {hasFallbackPin && (
                        <Button asChild variant="outline" className="min-h-12 flex-1 border-border-strong font-semibold">
                          <a
                            href={googleMapsPinUrl(task.fallback_latitude!, task.fallback_longitude!)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Town area fallback location for ${task.tracking_number}`}
                          >
                            <Navigation className="h-4 w-4" aria-hidden="true" />
                            Town area
                          </a>
                        </Button>
                      )}
                    </>
                  )}
                </div>

                {((task.attempt_count ?? 0) > 0 || task.current_status === 'ATTEMPT_FAILED') && (
                  <Button
                    variant="outline"
                    className="min-h-12 w-full border-border-strong text-sm font-semibold"
                    disabled={pending}
                    data-testid="view-attempt-history-btn"
                    onClick={() => void openHistoryModal(task)}
                  >
                    <ClipboardList className="h-4 w-4" aria-hidden="true" />
                    View attempt history {task.attempt_count ? `(${task.attempt_count})` : ''}
                  </Button>
                )}

                {task.current_status === 'ASSIGNED' && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-sm border border-border-strong bg-surface-subtle px-3 text-sm font-medium text-text">
                      <Input
                        type="checkbox"
                        className="!h-5 !w-5 shrink-0"
                        disabled={pending}
                        checked={selected.includes(task.parcel_id)}
                        onChange={event =>
                          setSelected(current =>
                            event.target.checked
                              ? [...current, task.parcel_id]
                              : current.filter(id => id !== task.parcel_id),
                          )
                        }
                      />
                      <span>Select for batch</span>
                    </label>
                    <Button
                      className="min-h-12 font-semibold"
                      disabled={pending || !!loadError}
                      data-testid="courier-start-run"
                      onClick={() =>
                        void run(async () => {
                          await portalRequest('/courier/parcels/' + path + '/start-run', {
                            method: 'POST',
                            token: accessToken,
                          });
                          updated('Delivery started.');
                        })
                      }
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Start delivery
                    </Button>
                  </div>
                )}

                {task.current_status === 'OUT_FOR_DELIVERY' && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Button
                      className="min-h-12 font-semibold"
                      disabled={pending}
                      onClick={() => {
                        closePanel();
                        setPanel({ id: task.parcel_id, type: 'proof' });
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Record delivery
                    </Button>
                    <Button
                      className="min-h-12 border-border-strong font-semibold"
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        closePanel();
                        setPanel({ id: task.parcel_id, type: 'failure' });
                      }}
                    >
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      Report failed attempt
                    </Button>
                  </div>
                )}

                {(active === 'proof' || active === 'failure') && (
                  <form
                    key={active}
                    className="space-y-4 rounded-md border border-border-strong bg-surface-subtle p-3.5"
                    onSubmit={event => submitAttempt(event, task, active)}
                  >
                    <fieldset disabled={pending} className="space-y-4">
                      {active === 'proof' ? (
                        <>
                          <div className="space-y-1.5">
                            <Label htmlFor={`recipient-${task.parcel_id}`} className="text-sm font-semibold text-text">
                              Recipient name
                            </Label>
                            <Input
                              id={`recipient-${task.parcel_id}`}
                              className="min-h-12 bg-surface"
                              name="name"
                              required
                              placeholder="Full name of person receiving parcel"
                            />
                          </div>

                          <div className="space-y-2">
                            <p className="text-sm font-semibold text-text">Proof of delivery method</p>
                            <Tabs
                              value={proofMode}
                              onValueChange={val => {
                                setProofMode(val as 'PHOTO' | 'SIGNATURE');
                                setActionError('');
                              }}
                            >
                              <TabsList className="grid h-12 w-full grid-cols-2">
                                <TabsTrigger value="PHOTO" className="min-h-10 gap-1.5 font-semibold">
                                  <Camera className="h-4 w-4" aria-hidden="true" />
                                  Photo proof
                                </TabsTrigger>
                                <TabsTrigger value="SIGNATURE" className="min-h-10 gap-1.5 font-semibold">
                                  <PenTool className="h-4 w-4" aria-hidden="true" />
                                  Customer signature
                                </TabsTrigger>
                              </TabsList>

                              <TabsContent value="PHOTO" className="space-y-3 pt-2">
                                {cameraError && <p className="text-sm text-text-muted">{cameraError}</p>}

                                {cameraActive ? (
                                  <div className="space-y-3 rounded-md border border-border-strong bg-surface p-3">
                                    <div className="relative aspect-video w-full overflow-hidden rounded-md bg-chrome">
                                      <video
                                        ref={node => {
                                          videoRef.current = node;
                                          if (node && streamRef.current && node.srcObject !== streamRef.current) {
                                            node.srcObject = streamRef.current;
                                            node.onloadedmetadata = () => {
                                              void node.play().catch(() => {});
                                            };
                                            void node.play().catch(() => {});
                                          }
                                        }}
                                        playsInline
                                        autoPlay
                                        muted
                                        className="h-full w-full object-cover"
                                      />
                                      {/* Geometric corner-bracket viewfinder reticle */}
                                      <div className="pointer-events-none absolute inset-4" aria-hidden="true">
                                        <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-primary" />
                                        <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-primary" />
                                        <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-primary" />
                                        <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-primary" />
                                      </div>
                                    </div>
                                    <div className="flex gap-2">
                                      <Button
                                        type="button"
                                        className="min-h-12 flex-1 font-semibold"
                                        onClick={() => captureSnapshot(task.parcel_id)}
                                      >
                                        <Camera className="h-4 w-4" aria-hidden="true" />
                                        Capture snapshot
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        className="min-h-12 border-border-strong"
                                        onClick={stopCamera}
                                      >
                                        Cancel camera
                                      </Button>
                                    </div>
                                  </div>
                                ) : capturedPhoto && capturedPhotoUrl ? (
                                  <div className="space-y-3 rounded-md border border-border-strong bg-surface p-3">
                                    <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-chrome">
                                      <img
                                        src={capturedPhotoUrl}
                                        alt="Captured proof snapshot"
                                        className="h-full w-full object-cover"
                                      />
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <p className="inline-flex items-center gap-1.5 font-mono text-sm font-medium tabular-nums text-status-success-ink">
                                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                        Photo ready ({Math.round(capturedPhoto.size / 1024)} KB)
                                      </p>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        className="min-h-12 border-border-strong"
                                        onClick={() => {
                                          if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
                                          setCapturedPhotoUrl('');
                                          setCapturedPhoto(null);
                                          void startCamera();
                                        }}
                                      >
                                        Retake photo
                                      </Button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-col gap-3">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="min-h-12 border-border-strong font-semibold"
                                      onClick={() => void startCamera()}
                                    >
                                      <Camera className="h-4 w-4" aria-hidden="true" />
                                      Open live camera
                                    </Button>
                                    <div className="space-y-1.5">
                                      <Label htmlFor={`photo-upload-${task.parcel_id}`} className="text-xs font-medium text-text-muted">
                                        Or upload image file
                                      </Label>
                                      <Input
                                        id={`photo-upload-${task.parcel_id}`}
                                        className="min-h-12 bg-surface"
                                        name="photo"
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        capture="environment"
                                      />
                                    </div>
                                  </div>
                                )}
                              </TabsContent>

                              <TabsContent value="SIGNATURE" className="space-y-3 pt-2">
                                <p className="text-sm text-text-muted">
                                  Sign on the touch pad below using finger, stylus, or mouse:
                                </p>
                                <div className="relative overflow-hidden rounded-md border border-border-strong bg-surface text-text">
                                  <canvas
                                    ref={canvasRef}
                                    width={360}
                                    height={160}
                                    className="h-40 w-full cursor-crosshair touch-none"
                                    onPointerDown={handlePointerDown}
                                    onPointerMove={handlePointerMove}
                                    onPointerUp={handlePointerUp}
                                    onPointerCancel={handlePointerUp}
                                  />
                                  {/* Dashed sign-here baseline */}
                                  <div
                                    className="pointer-events-none absolute inset-x-5 bottom-8 border-b border-dashed border-border-strong"
                                    aria-hidden="true"
                                  />
                                  {!hasSignature && (
                                    <span
                                      className="pointer-events-none absolute bottom-2.5 left-5 text-xs text-text-subtle"
                                      aria-hidden="true"
                                    >
                                      Sign above the line
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-medium text-text-muted">
                                    {hasSignature ? 'Signature recorded' : 'Touchpad ready'}
                                  </p>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="min-h-12 border-border-strong"
                                    onClick={clearSignature}
                                  >
                                    Clear signature
                                  </Button>
                                </div>
                              </TabsContent>
                            </Tabs>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="space-y-2">
                            <p className="text-sm font-semibold text-text">Failure reason</p>
                            <Input type="hidden" name="reason" value={failureReason} />
                            <div className="grid gap-2" role="radiogroup" aria-label="Failure reason">
                              {reasons.map(reason => {
                                const isSelected = failureReason === reason;
                                return (
                                  <Button
                                    key={reason}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    variant={isSelected ? 'default' : 'outline'}
                                    className="min-h-12 w-full justify-start border-border-strong px-3.5 text-left font-medium"
                                    onClick={() => setFailureReason(reason)}
                                  >
                                    {statusLabel(reason)}
                                  </Button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor={`notes-${task.parcel_id}`} className="text-sm font-semibold text-text">
                              Notes {failureReason === 'OTHER' ? '(required, min 15 chars)' : '(optional)'}
                            </Label>
                            <Input
                              id={`notes-${task.parcel_id}`}
                              className="min-h-12 bg-surface"
                              name="notes"
                              placeholder="Add delivery attempt details…"
                            />
                          </div>
                        </>
                      )}

                      <Button className="min-h-12 w-full font-semibold" disabled={pending}>
                        {pending ? 'Saving…' : active === 'proof' ? 'Confirm delivery' : 'Save attempt'}
                      </Button>
                    </fieldset>
                  </form>
                )}

                {active && (
                  <Button
                    className="min-h-12 w-full"
                    variant="ghost"
                    disabled={pending}
                    onClick={closePanel}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Close details
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </main>

      {/* Bottom-Anchored Sticky Thumb-Zone Action Bar (>=48px touch targets) */}
      <div className="sticky bottom-0 z-20 border-t border-border-strong bg-surface">
        <div className="mx-auto flex max-w-lg items-center gap-2 px-4 py-3">
          {batchIds.length > 0 ? (
            <Button
              className="min-h-12 w-full font-semibold"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  await portalRequest('/courier/runs/start-batch', {
                    method: 'POST',
                    token: accessToken,
                    body: { parcel_ids: batchIds },
                  });
                  updated('Selected deliveries started.');
                })
              }
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Start selected deliveries ({batchIds.length})
            </Button>
          ) : activeOutForDelivery ? (
            <>
              <Button
                className="min-h-12 flex-1 font-semibold"
                disabled={pending}
                onClick={() => {
                  closePanel();
                  setPanel({ id: activeOutForDelivery.parcel_id, type: 'proof' });
                }}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Complete {activeOutForDelivery.tracking_number}
              </Button>
              <Button
                variant="outline"
                className="min-h-12 border-border-strong font-semibold"
                disabled={pending}
                onClick={() => {
                  closePanel();
                  setPanel({ id: activeOutForDelivery.parcel_id, type: 'failure' });
                }}
              >
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Fail
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              className="min-h-12 w-full border-border-strong font-semibold"
              disabled={pending}
              onClick={() => setRevision(value => value + 1)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh tasks
            </Button>
          )}
        </div>
      </div>

      {/* Attempt History Modal */}
      <Dialog open={!!historyTask} onOpenChange={open => { if (!open) setHistoryTask(null); }}>
        <DialogContent className="max-w-lg p-0">
          <DialogHeader className="border-b border-border p-4">
            <DialogTitle className="text-base font-semibold">Delivery attempt history</DialogTitle>
            <DialogDescription className="font-mono text-xs tabular-nums text-text-muted">
              Tracking: {historyTask?.tracking_number} · {historyTask?.delivery_city}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-96 space-y-3 overflow-y-auto p-4">
            {historyLoading ? (
              <p className="text-sm text-text-muted">Loading attempt history…</p>
            ) : historyError ? (
              <p role="alert" className="text-sm text-text-muted">
                {historyError}
              </p>
            ) : !historyData?.attempts?.length ? (
              <p className="text-sm text-text-muted">No delivery attempts recorded for this parcel.</p>
            ) : (
              <div className="space-y-3">
                {historyData.attempts.map((attempt, index) => {
                  const isSuccess = attempt.outcome === 'SUCCESS';
                  const dateStr = attempt.attempted_at ? new Date(attempt.attempted_at).toLocaleString() : '';
                  return (
                    <div
                      key={attempt.attempt_id || attempt.id || index}
                      className="space-y-2 rounded-lg border border-border bg-surface-subtle p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold tabular-nums text-text">
                          Attempt {attempt.attempt_number} of 3
                        </span>
                        <Badge variant={isSuccess ? 'success' : 'warning'}>
                          {isSuccess ? 'Delivered' : 'Attempt failed'}
                        </Badge>
                      </div>

                      {(attempt.failure_reason_code || attempt.reason_code) && (
                        <p className="text-xs">
                          <span className="font-medium text-text">Reason: </span>
                          <span className="text-text-muted">
                            {statusLabel(attempt.failure_reason_code || attempt.reason_code || '')}
                          </span>
                        </p>
                      )}

                      {attempt.notes && (
                        <p className="text-xs">
                          <span className="font-medium text-text">Notes: </span>
                          <span className="text-text-muted">{attempt.notes}</span>
                        </p>
                      )}

                      {attempt.received_by_name && (
                        <p className="text-xs">
                          <span className="font-medium text-text">Received by: </span>
                          <span className="text-text-muted">{attempt.received_by_name}</span>
                        </p>
                      )}

                      {attempt.proof_type && (
                        <p className="text-xs">
                          <span className="font-medium text-text">Proof type: </span>
                          <span className="text-text-muted">{statusLabel(attempt.proof_type)}</span>
                        </p>
                      )}

                      {attempt.proof_attachment_url && (
                        <div className="pt-1">
                          <p className="mb-1 text-xs font-medium text-text">Proof attachment:</p>
                          <div className="relative aspect-video w-48 overflow-hidden rounded-md border border-border bg-chrome">
                            <img
                              src={attempt.proof_attachment_url}
                              alt="Proof of delivery"
                              className="h-full w-full object-cover"
                            />
                          </div>
                        </div>
                      )}

                      {dateStr && (
                        <p className="border-t border-border pt-1 font-mono text-xs tabular-nums text-text-muted">
                          {dateStr}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="flex justify-end border-t border-border bg-surface-subtle p-3">
            <Button variant="outline" className="min-h-12" onClick={() => setHistoryTask(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
