import { Download, Printer, ShieldCheck } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { Separator } from '@/shared/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import {
  buildParcelQrPayload,
  generateQrDataUrl,
  ParcelQrCode,
} from '@/shared/components/vectors/ParcelQrCode';
import { formatWeightKg, formatZoneName, statusLabel } from './api';
import type { AddressSnapshot } from './ParcelDetailSections';

export type ReceiptData = {
  receipt_number: string;
  parcel_id?: string;
  tracking_number: string;
  booking_date?: string;
  customer_name?: string;
  service_level?: string;
  financial_summary: {
    currency?: string;
    price_cents?: number;
    total_fee_formatted: string;
    pricing_rule_id?: string;
    pricing_rule_version?: number;
  };
  package_summary?: {
    chargeable_weight_kg?: number;
    origin_zone?: string;
    destination_zone?: string;
  };
  payment_status: string;
};

export type ReceiptParcelContext = {
  serviceLevel?: string;
  itemDescription?: string;
  specialInstructions?: string;
  chargeableWeightKg?: number;
  dimensions?: { length_cm: number; width_cm: number; height_cm: number };
  pickup?: AddressSnapshot;
  dropoff?: AddressSnapshot;
  originZoneId?: string;
  destinationZoneId?: string;
};

function formatPaymentLabel(status: string): string {
  const key = status.toUpperCase();
  if (key === 'NOT_TRACKED' || key === 'PENDING') return 'Pay on pickup / Cash or Card';
  return statusLabel(status);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getReceiptQrPayload(receipt: ReceiptData, ctx?: ReceiptParcelContext): string {
  return buildParcelQrPayload({
    trackingNumber: receipt.tracking_number,
    receiptNumber: receipt.receipt_number,
    parcelId: receipt.parcel_id,
    serviceLevel: ctx?.serviceLevel || receipt.service_level,
    totalFormatted: receipt.financial_summary.total_fee_formatted,
    pickupName: ctx?.pickup?.contact_name || receipt.customer_name,
    pickupPhone: ctx?.pickup?.contact_phone,
    pickupCity: ctx?.pickup?.city,
    pickupPostal: ctx?.pickup?.postal_code,
    dropoffName: ctx?.dropoff?.contact_name,
    dropoffPhone: ctx?.dropoff?.contact_phone,
    dropoffCity: ctx?.dropoff?.city,
    dropoffPostal: ctx?.dropoff?.postal_code,
  });
}

function buildPrintableReceiptHtml(receipt: ReceiptData, qrDataUrl: string, ctx?: ReceiptParcelContext): string {
  const issued = receipt.booking_date
    ? new Date(receipt.booking_date).toLocaleString('en-LK')
    : new Date().toLocaleString('en-LK');
  const service = statusLabel(ctx?.serviceLevel || receipt.service_level || 'STANDARD');
  const weightText = formatWeightKg(
    ctx?.chargeableWeightKg ?? receipt.package_summary?.chargeable_weight_kg ?? 0,
  );
  const dimsText = ctx?.dimensions
    ? `${ctx.dimensions.length_cm} × ${ctx.dimensions.width_cm} × ${ctx.dimensions.height_cm} cm`
    : '—';
  const originZone = formatZoneName(ctx?.originZoneId || receipt.package_summary?.origin_zone);
  const destZone = formatZoneName(ctx?.destinationZoneId || receipt.package_summary?.destination_zone);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(receipt.receipt_number)} — SwiftDrop Official Receipt & Quotation</title>
<style>
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: system-ui, -apple-system, sans-serif; color: hsl(222 47% 11%); background: hsl(210 40% 98%); margin: 0; padding: 32px; }
  .sheet { max-width: 780px; margin: 0 auto; background: white; border: 1px solid hsl(214 32% 91%); border-radius: 12px; overflow: hidden; }
  .banner { background: hsl(222 47% 11%); color: hsl(210 40% 98%); padding: 24px 28px; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .muted { color: hsl(215 16% 47%); font-size: 12px; }
  .banner-muted { color: hsl(215 20% 65%); font-size: 12px; }
  .body { padding: 24px 28px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; }
  .box { background: hsl(210 40% 98%); border: 1px solid hsl(214 32% 91%); border-radius: 8px; padding: 14px; font-size: 13px; }
  .tbl { display: table; width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
  .tr { display: table-row; }
  .th, .td { display: table-cell; text-align: left; padding: 10px 8px; border-bottom: 1px solid hsl(214 32% 91%); vertical-align: top; }
  .th { color: hsl(215 16% 47%); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; font-weight: 600; }
  .right { text-align: right; font-family: ui-monospace, monospace; }
  .total { font-size: 16px; font-weight: 700; }
  .legal { margin-top: 20px; padding-top: 14px; border-top: 1px solid hsl(214 32% 91%); font-size: 11px; color: hsl(215 16% 47%); line-height: 1.5; }
  @page { size: A4; margin: 12mm; }
  @media print { body { background: white; padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="banner">
      <div>
        <div style="font-size:18px;font-weight:700;">SwiftDrop Logistics (Pvt) Ltd.</div>
        <div class="banner-muted">Reg. No: PV-00248912 · No. 45, Galle Road, Colombo 03, Sri Lanka</div>
        <div class="banner-muted">support@swiftdrop.work · +94 11 234 5678</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;letter-spacing:0.08em;color:hsl(199 89% 60%);font-weight:600;">OFFICIAL RECEIPT &amp; QUOTATION</div>
        <div style="font-family:ui-monospace,monospace;font-size:14px;font-weight:600;margin-top:4px;">${escapeHtml(receipt.receipt_number)}</div>
        <div class="banner-muted">Issued: ${escapeHtml(issued)}</div>
      </div>
    </div>
    <div class="body">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;padding:14px;background:hsl(210 40% 98%);border:1px solid hsl(214 32% 91%);border-radius:8px;">
        <div>
          <div class="muted">Waybill / Tracking Number</div>
          <div style="font-family:ui-monospace,monospace;font-size:18px;font-weight:700;margin-top:2px;">${escapeHtml(receipt.tracking_number)}</div>
          <div style="font-size:12px;font-weight:600;margin-top:6px;">${escapeHtml(service)} · ${escapeHtml(formatPaymentLabel(receipt.payment_status))}</div>
          <div class="muted" style="margin-top:4px;">Scan QR for Parcel ID, pickup &amp; recipient mobile numbers.</div>
        </div>
        ${qrDataUrl ? `<div style="background:white;padding:6px;border:1px solid hsl(214 32% 91%);border-radius:8px;flex-shrink:0;"><img src="${qrDataUrl}" alt="Waybill QR Code" width="96" height="96" style="display:block;" /></div>` : ''}
      </div>
      <div class="grid">
        <div class="box">
          <div class="muted">Shipper (Pickup${originZone ? ` · ${escapeHtml(originZone)}` : ''})</div>
          <div style="font-weight:600;margin-top:4px;">${escapeHtml(ctx?.pickup?.contact_name || receipt.customer_name || '—')}</div>
          ${ctx?.pickup?.contact_phone ? `<div>${escapeHtml(ctx.pickup.contact_phone)}</div>` : ''}
          ${ctx?.pickup?.address_line1 ? `<div class="muted">${escapeHtml(ctx.pickup.address_line1)}</div>` : ''}
          ${ctx?.pickup?.city ? `<div class="muted">${escapeHtml([ctx.pickup.city, ctx.pickup.postal_code].filter(Boolean).join(' · '))}</div>` : ''}
        </div>
        <div class="box">
          <div class="muted">Consignee (Delivery${destZone ? ` · ${escapeHtml(destZone)}` : ''})</div>
          <div style="font-weight:600;margin-top:4px;">${escapeHtml(ctx?.dropoff?.contact_name || '—')}</div>
          ${ctx?.dropoff?.contact_phone ? `<div>${escapeHtml(ctx.dropoff.contact_phone)}</div>` : ''}
          ${ctx?.dropoff?.address_line1 ? `<div class="muted">${escapeHtml(ctx.dropoff.address_line1)}</div>` : ''}
          ${ctx?.dropoff?.city ? `<div class="muted">${escapeHtml([ctx.dropoff.city, ctx.dropoff.postal_code].filter(Boolean).join(' · '))}</div>` : ''}
        </div>
      </div>
      <div class="tbl">
        <div class="tr">
          <div class="th">Description</div><div class="th">Specs</div><div class="th">Tariff Ref</div><div class="th right">Amount</div>
        </div>
        <div class="tr">
          <div class="td"><strong>${escapeHtml(service)} Courier Delivery</strong>${ctx?.itemDescription ? `<div class="muted">${escapeHtml(ctx.itemDescription)}</div>` : ''}</div>
          <div class="td">${escapeHtml(weightText)}<div class="muted">${escapeHtml(dimsText)}</div></div>
          <div class="td" style="font-family:ui-monospace,monospace;font-size:11px;">${escapeHtml(receipt.financial_summary.pricing_rule_id || 'Standard Tariff')}${receipt.financial_summary.pricing_rule_version ? ` v${receipt.financial_summary.pricing_rule_version}` : ''}</div>
          <div class="td right">${escapeHtml(receipt.financial_summary.total_fee_formatted)}</div>
        </div>
        <div class="tr">
          <div class="td muted">Statutory Levies &amp; Taxes (Inclusive)</div><div class="td"></div><div class="td"></div>
          <div class="td right muted">LKR 0.00</div>
        </div>
        <div class="tr">
          <div class="td total">Total Quoted / Payable</div><div class="td"></div><div class="td"></div>
          <div class="td right total">${escapeHtml(receipt.financial_summary.total_fee_formatted)}</div>
        </div>
      </div>
      <div class="legal">
        Subject to SwiftDrop Logistics (Pvt) Ltd. Standard Conditions of Carriage. Quoted delivery rates are binding upon booking confirmation. Retain this document for claims, accounting, and proof-of-dispatch verification. Computer-generated official document; valid without physical signature.
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function downloadPrintableReceiptHtml(receipt: ReceiptData, ctx?: ReceiptParcelContext) {
  const qrUrl = await generateQrDataUrl(getReceiptQrPayload(receipt, ctx), 192).catch(() => '');
  const html = buildPrintableReceiptHtml(receipt, qrUrl, ctx);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `swiftdrop-receipt-${receipt.tracking_number}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function printReceiptPdf(receipt: ReceiptData, ctx?: ReceiptParcelContext) {
  const qrUrl = await generateQrDataUrl(getReceiptQrPayload(receipt, ctx), 192).catch(() => '');
  const html = buildPrintableReceiptHtml(receipt, qrUrl, ctx);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();
  win.addEventListener('afterprint', cleanup, { once: true });
  win.focus();
  win.print();
  window.setTimeout(cleanup, 60_000);
}

export function OfficialReceiptDialog({
  open,
  onOpenChange,
  receipt,
  context,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receipt: ReceiptData;
  context?: ReceiptParcelContext;
}) {
  const issuedAt = receipt.booking_date
    ? new Date(receipt.booking_date).toLocaleString('en-LK')
    : new Date().toLocaleString('en-LK');
  const service = statusLabel(context?.serviceLevel || receipt.service_level || 'STANDARD');
  const weightKg = context?.chargeableWeightKg ?? receipt.package_summary?.chargeable_weight_kg;
  const originZone = formatZoneName(context?.originZoneId || receipt.package_summary?.origin_zone);
  const destZone = formatZoneName(context?.destinationZoneId || receipt.package_summary?.destination_zone);
  const qrPayload = getReceiptQrPayload(receipt, context);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[88dvh] w-[calc(100%-2rem)] flex-col overflow-hidden p-0 sm:max-w-[760px]"
        data-testid="booking-receipt"
      >
        <DialogTitle className="sr-only">Official Receipt and Quotation {receipt.receipt_number}</DialogTitle>
        <DialogDescription className="sr-only">
          Official SwiftDrop booking receipt and tariff quotation for {receipt.tracking_number}.
        </DialogDescription>

        {/* Editorial Business Banner */}
        <div className="bg-chrome px-6 py-5 pr-12 text-chrome-foreground">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <SwiftDropLogoMark className="mt-0.5 size-9 shrink-0 rounded-full" />
              <div className="space-y-0.5">
                <p className="font-display text-base font-semibold tracking-tight text-chrome-foreground">
                  SwiftDrop Logistics (Pvt) Ltd.
                </p>
                <p className="text-xs text-chrome-muted">
                  Reg. No: PV-00248912 · No. 45, Galle Road, Colombo 03, Sri Lanka
                </p>
                <p className="font-mono text-xs text-chrome-muted">
                  support@swiftdrop.work · +94 11 234 5678
                </p>
              </div>
            </div>

            <div className="space-y-1 text-left sm:text-right">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-chrome-accent">
                Official Receipt &amp; Quotation
              </p>
              <p className="font-mono text-sm font-semibold tabular-nums text-chrome-foreground">
                {receipt.receipt_number}
              </p>
              <p className="font-mono text-xs tabular-nums text-chrome-muted">
                Issued: {issuedAt}
              </p>
            </div>
          </div>
        </div>

        {/* Scrollable Document Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Tracking & Waybill QR Strip */}
          <div className="flex flex-col justify-between gap-4 rounded-md border border-border bg-surface-subtle p-4 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="space-y-0.5">
                <span className="text-xs font-medium text-text-muted">Waybill / Tracking number</span>
                <p className="font-mono text-xl font-semibold tracking-tight tabular-nums text-text">
                  {receipt.tracking_number}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="neutral">{service}</Badge>
                <Badge variant="active" showDot={false}>
                  {formatPaymentLabel(receipt.payment_status)}
                </Badge>
              </div>
              <p className="text-xs text-text-muted">
                Scan QR for parcel ID, pickup &amp; recipient mobile numbers.
              </p>
            </div>
            <ParcelQrCode payload={qrPayload} trackingNumber={receipt.tracking_number} />
          </div>

          {/* Shipper & Consignee */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 rounded-md border border-border bg-surface p-4 text-sm">
              <p className="text-xs font-medium text-text-muted">
                Shipper (Pickup{originZone ? ` · ${originZone}` : ''})
              </p>
              <p className="font-semibold text-text">
                {context?.pickup?.contact_name || receipt.customer_name || '—'}
              </p>
              {context?.pickup?.contact_phone && (
                <p className="font-mono text-xs tabular-nums text-text-muted">{context.pickup.contact_phone}</p>
              )}
              {context?.pickup?.address_line1 && (
                <p className="text-xs text-text-muted">{context.pickup.address_line1}</p>
              )}
              {context?.pickup?.city && (
                <p className="text-xs text-text-muted">
                  {[context.pickup.city, context.pickup.postal_code].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            <div className="space-y-1 rounded-md border border-border bg-surface p-4 text-sm">
              <p className="text-xs font-medium text-text-muted">
                Consignee (Delivery{destZone ? ` · ${destZone}` : ''})
              </p>
              <p className="font-semibold text-text">{context?.dropoff?.contact_name || '—'}</p>
              {context?.dropoff?.contact_phone && (
                <p className="font-mono text-xs tabular-nums text-text-muted">{context.dropoff.contact_phone}</p>
              )}
              {context?.dropoff?.address_line1 && (
                <p className="text-xs text-text-muted">{context.dropoff.address_line1}</p>
              )}
              {context?.dropoff?.city && (
                <p className="text-xs text-text-muted">
                  {[context.dropoff.city, context.dropoff.postal_code].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>

          {/* Itemized Quotation Table */}
          <div className="overflow-hidden rounded-md border border-border">
            <Table aria-label="Itemized tariff quotation">
              <TableHeader>
                <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
                  <TableHead>Service &amp; item</TableHead>
                  <TableHead>Specs</TableHead>
                  <TableHead className="hidden sm:table-cell">Tariff ref</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>
                    <p className="font-medium text-text">{service} Courier Delivery</p>
                    {context?.itemDescription && (
                      <p className="text-xs text-text-muted">{context.itemDescription}</p>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-text-muted">
                    <p>{weightKg !== undefined ? formatWeightKg(weightKg) : '—'}</p>
                    {context?.dimensions && (
                      <p>
                        {context.dimensions.length_cm}×{context.dimensions.width_cm}×{context.dimensions.height_cm} cm
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs text-text-muted sm:table-cell">
                    {receipt.financial_summary.pricing_rule_id || 'Standard'}
                    {receipt.financial_summary.pricing_rule_version
                      ? ` v${receipt.financial_summary.pricing_rule_version}`
                      : ''}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono font-medium tabular-nums text-text">
                    {receipt.financial_summary.total_fee_formatted}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell colSpan={3} className="text-xs text-text-muted">
                    Statutory levies &amp; applicable taxes (inclusive)
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono text-xs tabular-nums text-text-muted">
                    {receipt.financial_summary.currency || 'LKR'} 0.00
                  </TableCell>
                </TableRow>
                <TableRow className="bg-surface-subtle hover:bg-surface-subtle">
                  <TableCell colSpan={3} className="font-display text-sm font-semibold text-text">
                    Total quoted / payable
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono text-base font-bold tabular-nums text-text">
                    {receipt.financial_summary.total_fee_formatted}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <Separator />

          {/* Legal Terms & Verification */}
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-status-success-ink" aria-hidden="true" />
            <p>
              Subject to SwiftDrop Logistics (Pvt) Ltd. Standard Conditions of Carriage. Quoted delivery fees are
              binding upon booking confirmation. Retain this official receipt for accounting, tax, and claim
              verification. Computer-generated document — valid without physical signature.
            </p>
          </div>
        </div>

        {/* Actions Footer (hidden automatically in @media print) */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-surface-subtle px-6 py-4">
          <Button
            type="button"
            variant="outline"
            className="h-10 gap-2 rounded-full px-4 tp-press"
            onClick={() => void downloadPrintableReceiptHtml(receipt, context)}
          >
            <Download className="size-4" aria-hidden="true" />
            Download receipt
          </Button>
          <Button
            type="button"
            className="h-10 gap-2 rounded-full px-5 tp-press"
            onClick={() => void printReceiptPdf(receipt, context)}
          >
            <Printer className="size-4" aria-hidden="true" />
            Print / Save PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
