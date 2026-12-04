import { useState } from 'react';
import { Printer } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import {
  buildParcelQrPayload,
  generateQrDataUrl,
  ParcelQrCode,
} from '@/shared/components/vectors/ParcelQrCode';
import { formatZoneName } from '@/features/customer-merchant/portal/api';

export type WaybillLabelItem = {
  parcelId?: string;
  trackingNumber: string;
  merchantReference?: string;
  serviceLevel?: string;
  feeFormatted?: string;
  pickupName?: string;
  pickupPhone?: string;
  pickupCity?: string;
  pickupPostal?: string;
  dropoffName?: string;
  dropoffPhone?: string;
  dropoffAddress?: string;
  dropoffCity?: string;
  dropoffPostal?: string;
  dropoffZoneId?: string;
  weightKg?: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function WaybillLabelSheet({
  labels,
  onClose,
}: {
  labels: WaybillLabelItem[];
  onClose: () => void;
}) {
  const [printing, setPrinting] = useState(false);

  if (labels.length === 0) return null;

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const qrUrls = await Promise.all(
        labels.map((item) =>
          generateQrDataUrl(
            buildParcelQrPayload({
              trackingNumber: item.trackingNumber,
              receiptNumber: item.merchantReference || item.trackingNumber,
              parcelId: item.parcelId,
              serviceLevel: item.serviceLevel || 'STANDARD',
              totalFormatted: item.feeFormatted || 'Prepaid / B2B',
              pickupName: item.pickupName,
              pickupPhone: item.pickupPhone,
              pickupCity: item.pickupCity,
              pickupPostal: item.pickupPostal,
              dropoffName: item.dropoffName,
              dropoffPhone: item.dropoffPhone,
              dropoffCity: item.dropoffCity,
              dropoffPostal: item.dropoffPostal,
            }),
            240,
          ),
        ),
      );

      const labelHtml = labels
        .map((item, idx) => {
          const zoneText = item.dropoffZoneId ? formatZoneName(item.dropoffZoneId) : '';
          return `
            <div class="label-page">
              <div class="header">
                <div>
                  <div class="brand">SWIFTDROP</div>
                  <div class="sub">Official shipping label</div>
                </div>
                <div class="service">${escapeHtml(item.serviceLevel || 'STANDARD')}</div>
              </div>
              <div class="tracking-row">
                <div class="tracking-info">
                  <div class="caption">Tracking number</div>
                  <div class="tracking">${escapeHtml(item.trackingNumber)}</div>
                  ${
                    item.merchantReference
                      ? `<div class="ref">Order ref: ${escapeHtml(item.merchantReference)}</div>`
                      : ''
                  }
                </div>
                <img src="${qrUrls[idx]}" alt="Waybill QR" class="qr" />
              </div>
              <div class="block">
                <div class="caption">Deliver to</div>
                <div class="name">${escapeHtml(item.dropoffName || 'Recipient')}</div>
                ${item.dropoffPhone ? `<div class="mono">${escapeHtml(item.dropoffPhone)}</div>` : ''}
                ${item.dropoffAddress ? `<div class="addr">${escapeHtml(item.dropoffAddress)}</div>` : ''}
                <div class="addr">${escapeHtml(
                  [item.dropoffCity, item.dropoffPostal, zoneText].filter(Boolean).join(', '),
                )}</div>
              </div>
              <div class="footer">
                <div>From: ${escapeHtml(item.pickupName || 'Merchant')}</div>
                <div>${item.weightKg ? `${item.weightKg} kg` : ''}</div>
              </div>
            </div>
          `;
        })
        .join('\n');

      const win = window.open('', '_blank', 'width=560,height=760');
      if (!win) return;
      win.document.open();
      win.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>SwiftDrop Shipping Labels</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, sans-serif; color: black; background: white; }
  .label-page { width: 100%; max-width: 420px; margin: 16px auto; border: 2px solid black; border-radius: 10px; padding: 16px; page-break-after: always; break-after: page; }
  .label-page:last-child { page-break-after: auto; break-after: auto; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid silver; padding-bottom: 10px; margin-bottom: 12px; }
  .brand { font-weight: 800; font-size: 16px; letter-spacing: -0.02em; }
  .sub { font-size: 11px; color: dimgray; }
  .service { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 700; border: 1.5px solid black; padding: 3px 8px; border-radius: 999px; }
  .tracking-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1.5px solid silver; padding-bottom: 12px; margin-bottom: 12px; }
  .tracking-info { min-width: 0; }
  .caption { font-size: 10px; font-weight: 600; color: dimgray; text-transform: uppercase; margin-bottom: 2px; }
  .tracking { font-family: ui-monospace, monospace; font-size: 16px; font-weight: 700; word-break: break-all; }
  .ref { font-family: ui-monospace, monospace; font-size: 11px; color: dimgray; margin-top: 4px; }
  .qr { width: 96px; height: 96px; flex-shrink: 0; }
  .block { border-bottom: 1.5px solid silver; padding-bottom: 12px; margin-bottom: 10px; }
  .name { font-size: 15px; font-weight: 700; margin-bottom: 2px; }
  .mono { font-family: ui-monospace, monospace; font-size: 12px; margin-bottom: 4px; }
  .addr { font-size: 12px; color: black; line-height: 1.4; }
  .footer { display: flex; justify-content: space-between; font-size: 11px; color: dimgray; font-family: ui-monospace, monospace; }
  @media print { .label-page { margin: 0 auto; border-width: 1.5px; } }
</style>
</head>
<body>${labelHtml}</body>
</html>`);
      win.document.close();
      win.focus();
      setTimeout(() => {
        win.print();
      }, 250);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-dvh w-full max-w-xl flex-col overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-4 pr-12">
          <div>
            <DialogTitle className="text-base font-semibold">
              {labels.length === 1 ? 'Shipping label' : `Shipping labels (${labels.length})`}
            </DialogTitle>
            <DialogDescription className="text-xs text-text-muted">
              Print-ready 4×6 waybill with QR code for courier scanning
            </DialogDescription>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={printing}
            onClick={() => void handlePrint()}
            className="gap-1.5 rounded-full px-4 tp-press"
            data-testid="print-waybill-labels-btn"
          >
            <Printer className="size-4" strokeWidth={1.5} aria-hidden="true" />
            <span>{printing ? 'Preparing' : 'Print labels'}</span>
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-surface-subtle p-6">
          {labels.map((item) => {
            const qrPayload = buildParcelQrPayload({
              trackingNumber: item.trackingNumber,
              receiptNumber: item.merchantReference || item.trackingNumber,
              parcelId: item.parcelId,
              serviceLevel: item.serviceLevel || 'STANDARD',
              totalFormatted: item.feeFormatted || 'Prepaid / B2B',
              pickupName: item.pickupName,
              pickupPhone: item.pickupPhone,
              pickupCity: item.pickupCity,
              pickupPostal: item.pickupPostal,
              dropoffName: item.dropoffName,
              dropoffPhone: item.dropoffPhone,
              dropoffCity: item.dropoffCity,
              dropoffPostal: item.dropoffPostal,
            });
            return (
              <div
                key={item.trackingNumber}
                className="rounded-xl border border-border-strong bg-surface p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <p className="font-display text-sm font-semibold text-text">SwiftDrop</p>
                    <p className="text-xs text-text-muted">Official waybill</p>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    {item.serviceLevel || 'STANDARD'}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-4 border-b border-border pb-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-text-subtle">Tracking number</p>
                    <p className="break-all font-mono text-base font-semibold tabular-nums text-text">
                      {item.trackingNumber}
                    </p>
                    {item.merchantReference && (
                      <p className="font-mono text-xs tabular-nums text-text-muted">
                        Order ref: {item.merchantReference}
                      </p>
                    )}
                  </div>
                  <ParcelQrCode payload={qrPayload} trackingNumber={item.trackingNumber} size={88} />
                </div>

                <div className="space-y-1">
                  <p className="text-xs font-medium text-text-subtle">Deliver to</p>
                  <p className="text-sm font-semibold text-text">{item.dropoffName || 'Recipient'}</p>
                  {item.dropoffPhone && (
                    <p className="font-mono text-xs tabular-nums text-text-muted">{item.dropoffPhone}</p>
                  )}
                  {item.dropoffAddress && (
                    <p className="text-xs text-text-muted">{item.dropoffAddress}</p>
                  )}
                  <p className="text-xs text-text-muted">
                    {[
                      item.dropoffCity,
                      item.dropoffPostal,
                      item.dropoffZoneId ? formatZoneName(item.dropoffZoneId) : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
