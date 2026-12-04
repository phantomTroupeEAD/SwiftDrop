import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  MapPin,
  Package,
  QrCode,
  Search,
  VideoOff,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { formatZoneName, statusLabel } from '@/features/customer-merchant/portal/api';
import { type CourierTask, extractTrackingFromQr } from './courierApi';

interface QrScannerTabProps {
  tasks: CourierTask[];
  onStartRun: (parcelId: string) => void;
  onOpenProof: (task: CourierTask) => void;
  onOpenFailure: (task: CourierTask) => void;
  pendingParcelId: string | null;
}

export function QrScannerTab({
  tasks,
  onStartRun,
  onOpenProof,
  onOpenFailure,
  pendingParcelId,
}: QrScannerTabProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [scannedRaw, setScannedRaw] = useState<string | null>(null);
  const [matchedTask, setMatchedTask] = useState<CourierTask | null>(null);
  const [notFoundTracking, setNotFoundTracking] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const resolveTracking = useCallback(
    (rawValue: string) => {
      const tracking = extractTrackingFromQr(rawValue) ?? '';
      setScannedRaw(tracking || rawValue);
      const match = tracking
        ? tasks.find((t) => t.tracking_number.toUpperCase() === tracking.toUpperCase())
        : undefined;
      if (match) {
        setMatchedTask(match);
        setNotFoundTracking(null);
      } else {
        setMatchedTask(null);
        setNotFoundTracking(tracking || rawValue);
      }
    },
    [tasks]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const decoded = jsQR(imageData.data, width, height, {
        inversionAttempts: 'dontInvert',
      });
      if (decoded?.data) {
        stopCamera();
        resolveTracking(decoded.data);
        return;
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [resolveTracking, stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    setNotFoundTracking(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      });
    } catch {
      setCameraError(
        'Camera is unavailable or blocked. Type the tracking number below instead'
      );
      setScanning(false);
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    resolveTracking(manualInput.trim());
  };

  return (
    <div className="space-y-5 max-w-xl mx-auto tp-fade-up">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-text">
          Scan parcel
        </h1>
        <p className="text-sm text-text-muted">
          Point your camera at the parcel label QR code
        </p>
      </div>

      <Card className="rounded-2xl border-border overflow-hidden">
        <CardContent className="p-5 space-y-4">
          {scanning ? (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden border border-chrome-line bg-chrome aspect-[4/3]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative size-48">
                    <span className="absolute top-0 left-0 size-7 border-t-4 border-l-4 border-primary rounded-tl-lg" />
                    <span className="absolute top-0 right-0 size-7 border-t-4 border-r-4 border-primary rounded-tr-lg" />
                    <span className="absolute bottom-0 left-0 size-7 border-b-4 border-l-4 border-primary rounded-bl-lg" />
                    <span className="absolute bottom-0 right-0 size-7 border-b-4 border-r-4 border-primary rounded-br-lg" />
                  </div>
                </div>
              </div>
              <canvas ref={canvasRef} className="hidden" />
              <Button
                type="button"
                variant="outline"
                onClick={stopCamera}
                className="w-full min-h-12 rounded-xl font-semibold tp-press"
              >
                <VideoOff className="size-4 mr-2" strokeWidth={1.5} />
                Stop camera
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-6 text-center space-y-4">
              <div className="size-12 rounded-2xl bg-surface mx-auto flex items-center justify-center border border-border text-primary">
                <QrCode className="size-6" strokeWidth={1.5} />
              </div>
              <Button
                type="button"
                onClick={startCamera}
                className="w-full min-h-12 rounded-xl text-sm font-semibold gap-2 tp-press"
              >
                <Camera className="size-4" strokeWidth={1.5} />
                Open camera
              </Button>
            </div>
          )}

          {cameraError && (
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-ink">
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualLookup} className="flex items-center gap-2 pt-1">
            <div className="relative flex flex-1 items-center rounded-xl border border-border bg-surface px-3 focus-within:border-border-strong">
              <Search className="size-4 text-text-subtle shrink-0" strokeWidth={1.5} />
              <Input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Type tracking number"
                className="min-h-12 border-0 bg-transparent px-2.5 font-mono text-sm shadow-none tp-input-bare"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              className="min-h-12 px-5 rounded-xl font-semibold tp-press"
            >
              Find
            </Button>
          </form>
        </CardContent>
      </Card>

      {matchedTask && (
        <Card className="rounded-2xl border-primary tp-fade-up">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-medium tabular-nums text-text-muted">
                {matchedTask.tracking_number}
              </span>
              <Badge variant={matchedTask.current_status === 'OUT_FOR_DELIVERY' ? 'active' : 'neutral'}>
                {matchedTask.current_status === 'OUT_FOR_DELIVERY'
                  ? 'Delivering'
                  : matchedTask.current_status === 'ASSIGNED'
                    ? 'Ready to start'
                    : statusLabel(matchedTask.current_status)}
              </Badge>
            </div>

            <div className="space-y-1">
              <p className="font-display text-lg font-semibold text-text">
                {matchedTask.recipient_name}
              </p>
              <p className="text-sm text-text-muted flex items-start gap-1.5">
                <MapPin className="size-4 text-primary shrink-0 mt-0.5" strokeWidth={1.5} />
                <span>
                  {matchedTask.delivery_street}, {matchedTask.delivery_city}
                </span>
              </p>
              {matchedTask.destination_zone && (
                <p className="text-xs text-text-subtle">
                  {formatZoneName(matchedTask.destination_zone)}
                </p>
              )}
            </div>

            {matchedTask.current_status === 'ASSIGNED' ||
            matchedTask.current_status === 'ATTEMPT_FAILED' ? (
              <Button
                type="button"
                disabled={pendingParcelId === matchedTask.parcel_id}
                onClick={() => onStartRun(matchedTask.parcel_id)}
                className="w-full min-h-12 rounded-xl font-semibold tp-press"
              >
                {pendingParcelId === matchedTask.parcel_id
                  ? 'Starting'
                  : matchedTask.current_status === 'ATTEMPT_FAILED'
                    ? 'Try delivery again'
                    : 'Start delivery'}
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  onClick={() => onOpenProof(matchedTask)}
                  className="min-h-12 rounded-xl font-semibold gap-2 tp-press"
                >
                  <CheckCircle2 className="size-4" strokeWidth={1.5} />
                  Delivered
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenFailure(matchedTask)}
                  className="min-h-12 rounded-xl font-semibold gap-2 border-border text-text-muted hover:border-status-error-border hover:bg-status-error-bg hover:text-status-error-ink tp-press"
                >
                  <XCircle className="size-4" strokeWidth={1.5} />
                  Can&apos;t deliver
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {notFoundTracking && (
        <Card className="rounded-xl border-status-warning-border bg-status-warning-bg tp-fade-up">
          <CardContent className="p-4 flex items-start gap-3">
            <Package className="size-5 text-status-warning-ink shrink-0 mt-0.5" strokeWidth={1.5} />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-status-warning-ink">
                Parcel not on your list
              </p>
              <p className="text-xs text-text-muted">
                <span className="font-mono font-medium text-text">{scannedRaw}</span> is not
                assigned to you right now
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
