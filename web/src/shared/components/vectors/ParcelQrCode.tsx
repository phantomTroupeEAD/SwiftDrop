import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Skeleton } from '@/shared/components/ui/skeleton';

export type ParcelQrPayloadInput = {
  trackingNumber: string;
  receiptNumber: string;
  parcelId?: string;
  serviceLevel?: string;
  totalFormatted: string;
  pickupName?: string;
  pickupPhone?: string;
  pickupCity?: string;
  pickupPostal?: string;
  dropoffName?: string;
  dropoffPhone?: string;
  dropoffCity?: string;
  dropoffPostal?: string;
};

export function buildParcelQrPayload(input: ParcelQrPayloadInput): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://swiftdrop.work';
  const lines = [
    'SWIFTDROP OFFICIAL WAYBILL',
    `Tracking: ${input.trackingNumber}`,
    `Receipt: ${input.receiptNumber}`,
    input.parcelId ? `Parcel ID: ${input.parcelId}` : '',
    `Service: ${input.serviceLevel || 'STANDARD'} | Total: ${input.totalFormatted}`,
    `Pickup: ${[input.pickupName, input.pickupPhone].filter(Boolean).join(' · ') || '—'}${input.pickupCity ? ` (${[input.pickupCity, input.pickupPostal].filter(Boolean).join(' ')})` : ''}`,
    `Recipient: ${[input.dropoffName, input.dropoffPhone].filter(Boolean).join(' · ') || '—'}${input.dropoffCity ? ` (${[input.dropoffCity, input.dropoffPostal].filter(Boolean).join(' ')})` : ''}`,
    `Track: ${origin}/track/${encodeURIComponent(input.trackingNumber)}`,
  ];
  return lines.filter(Boolean).join('\n');
}

export async function generateQrDataUrl(payload: string, size = 112): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
}

export function ParcelQrCode({
  payload,
  trackingNumber,
  size = 96,
}: {
  payload: string;
  trackingNumber: string;
  size?: number;
}) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    void generateQrDataUrl(payload, size * 2)
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [payload, size]);

  if (!dataUrl) {
    return <Skeleton className="size-24 shrink-0 rounded-md" />;
  }

  return (
    <div className="shrink-0 rounded-md border border-border bg-white p-1.5">
      <img
        src={dataUrl}
        alt={`QR code containing parcel ID, tracking ${trackingNumber}, pickup and recipient mobile numbers`}
        width={size}
        height={size}
        className="block size-24"
      />
    </div>
  );
}
