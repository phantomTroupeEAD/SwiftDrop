import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, CheckCircle2, PenTool } from 'lucide-react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { errorMessage, portalRequest } from '@/features/customer-merchant/portal/api';
import type { CourierTask } from './courierApi';
import { useCourierStore } from './courierStore';
import { enqueueOfflineAction } from './offlineQueue';

async function compressImageFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 350_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export function PodDeliverySheet({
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
  const [recipientName, setRecipientName] = useState('');
  const [proofMode, setProofMode] = useState<'PHOTO' | 'SIGNATURE'>('PHOTO');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  // Camera state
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

  // Idempotency ref for uploaded photo retry
  const uploadedProof = useRef<{ file: File; id: string; url: string; key: string }>();

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!task) {
      stopCamera();
      setRecipientName('');
      setProofMode('PHOTO');
      setCapturedPhoto(null);
      if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
      setCapturedPhotoUrl('');
      setCameraError('');
      setError('');
      setHasSignature(false);
      setSignatureData('');
      svgPathData.current = '';
    }
  }, [task]);

  useEffect(() => () => stopCamera(), []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      const video = videoRef.current;
      video.srcObject = streamRef.current;
      void video.play().catch(() => {});
    }
  }, [cameraActive]);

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
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `proof_${parcelId}_${Date.now()}.jpg`, { type: 'image/jpeg' });
        if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
        setCapturedPhoto(file);
        setCapturedPhotoUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      'image/jpeg',
      0.82,
    );
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    svgPathData.current = '';
    setSignatureData('');
    setHasSignature(false);
  }

  function canvasCoords(e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = canvasCoords(e);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'black';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawing.current = true;
    svgPathData.current += ` M ${x} ${y}`;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { x, y } = canvasCoords(e);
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
    if (svgPathData.current.length > 20) {
      const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}"><path d="${svgPathData.current.trim()}" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      setSignatureData('data:image/svg+xml;base64,' + btoa(svgStr));
      setHasSignature(true);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!task || pending) return;
    setError('');
    const cleanName = recipientName.trim();
    if (cleanName.length < 2) {
      setError('Please enter the recipient’s name (at least 2 characters).');
      return;
    }

    const formData = new FormData(e.currentTarget);
    const fileInput = formData.get('photo');
    const rawFile = capturedPhoto || (fileInput instanceof File && fileInput.size > 0 ? fileInput : null);

    if (proofMode === 'PHOTO' && !rawFile) {
      setError('Please capture a live photo or choose an image file.');
      return;
    }
    if (proofMode === 'SIGNATURE' && (!hasSignature || signatureData.length < 50)) {
      setError('Please have the recipient sign in the pad below.');
      return;
    }

    setPending(true);
    const idempotencyKey = crypto.randomUUID();
    const actionId = `pod_${task.parcel_id}_${Date.now()}`;

    try {
      const compressed = rawFile ? await compressImageFile(rawFile) : null;

      if (!isOnline) {
        await enqueueOfflineAction({
          id: actionId,
          parcelId: task.parcel_id,
          trackingNumber: task.tracking_number,
          type: proofMode === 'PHOTO' ? 'complete_photo' : 'complete_signature',
          idempotencyKey,
          receivedByName: cleanName,
          photoBlob: compressed ?? undefined,
          signatureData: proofMode === 'SIGNATURE' ? signatureData : undefined,
          createdAt: new Date().toISOString(),
        });
        logActivity({
          id: actionId,
          parcelId: task.parcel_id,
          trackingNumber: task.tracking_number,
          recipientName: cleanName,
          city: task.delivery_city,
          outcome: 'DELIVERED',
          proofType: proofMode,
          timestamp: new Date().toISOString(),
          offlinePending: true,
        });
        onSuccess(`Saved offline for ${task.tracking_number} — will sync automatically.`, true);
        return;
      }

      const path = `/deliveries/${encodeURIComponent(task.parcel_id)}`;
      if (proofMode === 'PHOTO' && compressed) {
        if (uploadedProof.current?.file !== compressed || uploadedProof.current.id !== task.parcel_id) {
          const payload = new FormData();
          payload.set('file', compressed);
          const uploaded = await portalRequest<{ photo_url: string }>(`${path}/proof-photo`, {
            method: 'POST',
            token,
            body: payload,
          });
          uploadedProof.current = { file: compressed, id: task.parcel_id, url: uploaded.photo_url, key: idempotencyKey };
        }
        await portalRequest(`${path}/complete`, {
          method: 'POST',
          token,
          idempotencyKey: uploadedProof.current.key,
          body: { proof_type: 'PHOTO', proof_url: uploadedProof.current.url, received_by_name: cleanName },
        });
        uploadedProof.current = undefined;
      } else {
        await portalRequest(`${path}/complete`, {
          method: 'POST',
          token,
          idempotencyKey,
          body: { proof_type: 'SIGNATURE', signature_data: signatureData, received_by_name: cleanName },
        });
      }

      logActivity({
        id: actionId,
        parcelId: task.parcel_id,
        trackingNumber: task.tracking_number,
        recipientName: cleanName,
        city: task.delivery_city,
        outcome: 'DELIVERED',
        proofType: proofMode,
        timestamp: new Date().toISOString(),
      });
      void queryClient.invalidateQueries({ queryKey: ['courier-manifest'] });
      onSuccess(`Delivered ${task.tracking_number} to ${cleanName}.`);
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
            <DialogTitle className="text-base font-semibold">Complete delivery</DialogTitle>
            {!isOnline && <Badge variant="warning">Offline mode</Badge>}
          </div>
          <DialogDescription className="font-mono text-xs tabular-nums text-text-muted">
            {task?.tracking_number} · {task?.recipient_name}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="pod-recipient-name" className="text-sm font-semibold text-text">
                  Received by
                </Label>
                {task?.recipient_name && recipientName !== task.recipient_name && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRecipientName(task.recipient_name)}
                    className="h-8 rounded-full px-3 text-xs"
                  >
                    Same as {task.recipient_name}
                  </Button>
                )}
              </div>
              <Input
                id="pod-recipient-name"
                name="name"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Full name of person receiving parcel"
                className="min-h-12 bg-surface"
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-text">Proof of delivery method</p>
              <Tabs
                value={proofMode}
                onValueChange={(val) => {
                  setProofMode(val as 'PHOTO' | 'SIGNATURE');
                  setError('');
                }}
              >
                <TabsList className="grid h-12 w-full grid-cols-2">
                  <TabsTrigger value="PHOTO" className="min-h-10 gap-1.5 font-semibold">
                    <Camera className="size-4" aria-hidden="true" />
                    Photo proof
                  </TabsTrigger>
                  <TabsTrigger value="SIGNATURE" className="min-h-10 gap-1.5 font-semibold">
                    <PenTool className="size-4" aria-hidden="true" />
                    Signature
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="PHOTO" className="space-y-3 pt-2">
                  {cameraError && <p className="text-sm text-text-muted">{cameraError}</p>}

                  {cameraActive ? (
                    <div className="space-y-3 rounded-md border border-border-strong bg-surface-subtle p-3">
                      <div className="relative aspect-video w-full overflow-hidden rounded-md bg-chrome">
                        <video
                          ref={(node) => {
                            videoRef.current = node;
                            if (node && streamRef.current && node.srcObject !== streamRef.current) {
                              node.srcObject = streamRef.current;
                              void node.play().catch(() => {});
                            }
                          }}
                          playsInline
                          autoPlay
                          muted
                          className="h-full w-full object-cover"
                        />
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
                          onClick={() => task && captureSnapshot(task.parcel_id)}
                        >
                          <Camera className="size-4" aria-hidden="true" />
                          Capture photo
                        </Button>
                        <Button type="button" variant="outline" className="min-h-12" onClick={stopCamera}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : capturedPhoto && capturedPhotoUrl ? (
                    <div className="space-y-3 rounded-md border border-border-strong bg-surface-subtle p-3">
                      <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-chrome">
                        <img src={capturedPhotoUrl} alt="Captured proof snapshot" className="h-full w-full object-cover" />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-status-success-ink">
                          <CheckCircle2 className="size-4" aria-hidden="true" />
                          Photo ready ({Math.round(capturedPhoto.size / 1024)} KB)
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          onClick={() => {
                            if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
                            setCapturedPhotoUrl('');
                            setCapturedPhoto(null);
                            void startCamera();
                          }}
                        >
                          Retake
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
                        <Camera className="size-4" aria-hidden="true" />
                        Open live camera
                      </Button>
                      <div className="space-y-1.5">
                        <Label htmlFor="pod-photo-file" className="text-xs font-medium text-text-muted">
                          Or choose photo from device
                        </Label>
                        <Input
                          id="pod-photo-file"
                          name="photo"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          className="min-h-12 bg-surface"
                        />
                      </div>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="SIGNATURE" className="space-y-3 pt-2">
                  <p className="text-xs text-text-muted">
                    Ask the recipient to sign inside the white box below:
                  </p>
                  <div className="relative overflow-hidden rounded-md border-2 border-border-strong bg-white text-black">
                    <canvas
                      ref={canvasRef}
                      width={520}
                      height={220}
                      className="h-44 w-full cursor-crosshair touch-none"
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                    />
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
                    <Button type="button" variant="outline" className="min-h-11" onClick={clearSignature}>
                      Clear
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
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
              {pending ? 'Saving…' : isOnline ? 'Confirm delivery' : 'Save offline'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
