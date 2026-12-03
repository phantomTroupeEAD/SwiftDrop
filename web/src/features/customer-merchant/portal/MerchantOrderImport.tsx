import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, RotateCcw, UploadCloud } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { errorMessage, portalRequest } from './api';
import { PortalErrorMessage } from './PortalLayout';
import {
  hasCoordinates,
  isShortGoogleMapsUrl,
  parseGoogleMapsUrl,
  resolveGoogleMapsLink,
} from '@/shared/lib/google-maps';

const requiredColumns = [
  'pickup_name', 'pickup_phone', 'pickup_address', 'pickup_city', 'pickup_zone_id',
  'dropoff_name', 'dropoff_phone', 'dropoff_address', 'dropoff_city', 'dropoff_zone_id',
  'weight_kg', 'length_cm', 'width_cm', 'height_cm', 'description',
] as const;

const optionalColumns = [
  'merchant_reference',
  'pickup_postal_code', 'pickup_latitude', 'pickup_longitude', 'pickup_map_link',
  'dropoff_postal_code', 'dropoff_latitude', 'dropoff_longitude', 'dropoff_map_link',
] as const;

const columns = [
  'merchant_reference',
  'pickup_name', 'pickup_phone', 'pickup_address', 'pickup_city', 'pickup_postal_code', 'pickup_zone_id',
  'pickup_latitude', 'pickup_longitude', 'pickup_map_link',
  'dropoff_name', 'dropoff_phone', 'dropoff_address', 'dropoff_city', 'dropoff_postal_code', 'dropoff_zone_id',
  'dropoff_latitude', 'dropoff_longitude', 'dropoff_map_link',
  'weight_kg', 'length_cm', 'width_cm', 'height_cm', 'description',
] as const;

type Column = typeof columns[number];
type Row = {
  line: number;
  key: string;
  fields: Record<Column, string>;
  locationNote?: string;
  result?: string;
  error?: string;
  validation?: string;
};
const template = columns.join(',') + '\r\n';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function normalizeSriLankanPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return '';
  if (/^0[1-9]\d{8}$/.test(cleaned)) return `+94${cleaned.slice(1)}`;
  if (/^94[1-9]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^[1-9]\d{8}$/.test(cleaned)) return `+94${cleaned}`;
  return cleaned;
}

function normalizeZoneId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function stripUnit(raw: string, unit: 'kg' | 'cm'): string {
  return raw.trim().replace(new RegExp(`\\s*${unit}$`, 'i'), '').trim();
}

function detectDelimiter(text: string): ',' | ';' | '\t' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<',' | ';' | '\t', number> = {
    ',': (firstLine.match(/,/g) ?? []).length,
    ';': (firstLine.match(/;/g) ?? []).length,
    '\t': (firstLine.match(/\t/g) ?? []).length,
  };
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) return '\t';
  return ',';
}

function parseCsv(text: string) {
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  let closed = false;
  const endCell = () => { row.push(value.trim()); value = ''; closed = false; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character !== '"') value += character;
      else if (text[index + 1] === '"') { value += '"'; index++; }
      else { quoted = false; closed = true; }
    } else if (character === delimiter) endCell();
    else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index++;
      endRow();
    } else if (character === '"' && !value && !closed) quoted = true;
    else if (character === '"' || closed) throw new Error('Use double quotes to enclose fields that contain commas or delimiters.');
    else value += character;
  }
  if (quoted) throw new Error('A quoted CSV field is missing its closing quote.');
  endRow();
  const rawHeader = rows.shift();
  if (!rawHeader) throw new Error('The CSV file is empty. Download the CSV template to get started.');

  // Trim trailing empty header cells (common when exported from Excel)
  while (rawHeader.length > 0 && rawHeader[rawHeader.length - 1] === '') rawHeader.pop();

  const normalizedHeader = rawHeader.map(cell => cell.toLowerCase().replace(/[\s-]+/g, '_'));
  const columnIndex = new Map<Column, number>();
  for (const col of columns) {
    const idx = normalizedHeader.indexOf(col);
    if (idx !== -1) columnIndex.set(col, idx);
  }
  const missingHeaders = requiredColumns.filter(col => !columnIndex.has(col));
  if (missingHeaders.length > 0) {
    throw new Error(`Missing required CSV column(s): ${missingHeaders.join(', ')}.`);
  }

  if (!rows.length || rows.length > 100) throw new Error('Upload between 1 and 100 orders at a time.');
  return rows.map((cells, index): Row => {
    const line = index + 2;
    const rawFields = Object.fromEntries(
      columns.map(col => {
        const idx = columnIndex.get(col);
        return [col, idx !== undefined ? (cells[idx] ?? '').trim() : ''];
      }),
    ) as Row['fields'];

    const fields: Row['fields'] = {
      ...rawFields,
      pickup_phone: normalizeSriLankanPhone(rawFields.pickup_phone),
      pickup_zone_id: normalizeZoneId(rawFields.pickup_zone_id),
      dropoff_phone: normalizeSriLankanPhone(rawFields.dropoff_phone),
      dropoff_zone_id: normalizeZoneId(rawFields.dropoff_zone_id),
      weight_kg: stripUnit(rawFields.weight_kg, 'kg'),
      length_cm: stripUnit(rawFields.length_cm, 'cm'),
      width_cm: stripUnit(rawFields.width_cm, 'cm'),
      height_cm: stripUnit(rawFields.height_cm, 'cm'),
    };

    for (const prefix of ['pickup', 'dropoff'] as const) {
      const latKey = `${prefix}_latitude` as const;
      const lngKey = `${prefix}_longitude` as const;
      const linkKey = `${prefix}_map_link` as const;
      if ((!fields[latKey] || !fields[lngKey]) && fields[linkKey]) {
        const parsed = parseGoogleMapsUrl(fields[linkKey]);
        if (parsed) {
          fields[latKey] = String(parsed.latitude);
          fields[lngKey] = String(parsed.longitude);
        }
      }
    }

    const bounded = (val: string, max: number) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0.01 && n <= max;
    };
    const optionalSet = new Set<string>(optionalColumns);
    const missingCells = columns.filter(column => !optionalSet.has(column) && !fields[column]);

    const validateCoordPair = (latRaw: string, lngRaw: string, label: string): string | undefined => {
      if (!latRaw && !lngRaw) return undefined;
      if (!latRaw || !lngRaw) return `${label} latitude and longitude must both be provided.`;
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (!hasCoordinates(lat, lng)) return `${label} coordinates must be valid (-90..90, -180..180).`;
      return undefined;
    };

    let validation: string | undefined;
    if (missingCells.length > 0) {
      validation = `Missing: ${missingCells.join(', ')}.`;
    } else if (![fields.pickup_phone, fields.dropoff_phone].every(phone => /^\+[1-9][0-9]{7,14}$/.test(phone))) {
      validation = 'Enter valid Sri Lankan phone numbers (e.g. 077 123 4567 or +94771234567).';
    } else if (![fields.pickup_zone_id, fields.dropoff_zone_id].every(zone => /^ZONE_[A-Z0-9_]{2,27}$/.test(zone))) {
      validation = 'Zone IDs must look like ZONE_BTM_01 (letters, numbers, underscores).';
    } else if ((fields.pickup_postal_code && !/^\d{5}$/.test(fields.pickup_postal_code)) ||
      (fields.dropoff_postal_code && !/^\d{5}$/.test(fields.dropoff_postal_code))) {
      validation = 'Optional postal codes must be 5 digits (e.g. 00100).';
    } else if (!bounded(fields.weight_kg, 30)) {
      validation = 'Weight must be 0.01 to 30 kg.';
    } else if (![fields.length_cm, fields.width_cm, fields.height_cm].every(val => bounded(val, 150))) {
      validation = 'Each dimension must be 0.01 to 150 cm.';
    } else {
      validation =
        validateCoordPair(fields.pickup_latitude, fields.pickup_longitude, 'Pickup') ??
        validateCoordPair(fields.dropoff_latitude, fields.dropoff_longitude, 'Dropoff');
    }
    return { line, key: createIdempotencyKey(), fields, validation };
  });
}

export function MerchantOrderImport({ token, onComplete }: { token: string | null; onComplete: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const importing = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const hasAttempted = rows.some(row => row.result || row.error);
  const validRows = rows.filter(row => !row.validation);
  const invalidCount = rows.length - validRows.length;
  const submittedCount = rows.filter(row => row.result).length;
  const processedCount = rows.filter(row => row.result || row.error).length;
  const progressPct = validRows.length > 0 ? Math.round((processedCount / validRows.length) * 100) : 0;

  return (
    <Card className="mt-6 border-border bg-surface">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle className="text-lg">Bulk CSV order import</CardTitle>
          </div>
          <CardDescription id="csv-contract">
            Dimensions, weight, and descriptions are validated in the preview before each order is submitted.
          </CardDescription>
        </div>
        <Button asChild variant="outline" size="sm">
          <a download="swiftdrop-orders.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download CSV template
          </a>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="rounded-md border border-dashed border-border-strong bg-surface-subtle p-5">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-primary">
                <UploadCloud className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="merchant-csv-upload" className="text-sm font-medium text-text">
                  CSV file
                </Label>
                <p className="text-xs text-text-muted">
                  UTF-8 comma, semicolon, or tab-separated · 1 to 100 orders · Max 256 KB
                </p>
              </div>
            </div>
            <Input
              id="merchant-csv-upload"
              ref={fileInput}
              type="file"
              aria-describedby="csv-contract"
              accept=".csv,text/csv"
              disabled={loading || busy || hasAttempted}
              data-testid="batch-csv-file-input"
              className="max-w-xs cursor-pointer bg-surface"
              onChange={async event => {
                const file = event.target.files?.[0];
                setRows([]);
                setError('');
                if (!file) return;
                setLoading(true);
                try {
                  if (file.size > 256_000) throw new Error('Choose a CSV file smaller than 256 KB.');
                  const parsed = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
                  const resolvedRows = await Promise.all(
                    parsed.map(async row => {
                      if (row.validation) return row;
                      const updatedFields = { ...row.fields };
                      let fallbackUsed = false;
                      for (const prefix of ['pickup', 'dropoff'] as const) {
                        const latKey = `${prefix}_latitude` as const;
                        const lngKey = `${prefix}_longitude` as const;
                        const linkKey = `${prefix}_map_link` as const;
                        const link = updatedFields[linkKey];
                        if ((!updatedFields[latKey] || !updatedFields[lngKey]) && link) {
                          if (isShortGoogleMapsUrl(link)) {
                            try {
                              const coords = await resolveGoogleMapsLink(link, token);
                              updatedFields[latKey] = String(coords.latitude);
                              updatedFields[lngKey] = String(coords.longitude);
                            } catch {
                              fallbackUsed = true;
                            }
                          } else {
                            fallbackUsed = true;
                          }
                        }
                      }
                      return {
                        ...row,
                        fields: updatedFields,
                        locationNote: fallbackUsed ? 'Map link unresolved; using postal code fallback.' : undefined,
                      };
                    }),
                  );
                  setRows(resolvedRows);
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : 'Could not read this CSV file.');
                } finally {
                  setLoading(false);
                }
              }}
            />
          </div>
        </div>

        <PortalErrorMessage message={error} />

        {loading && (
          <p role="status" className="text-sm text-text-muted">
            Reading CSV and resolving map links…
          </p>
        )}

        {rows.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-surface-subtle px-3.5 py-2.5 text-xs">
              <p role="status" className="font-medium text-text tabular-nums">
                {submittedCount} of {validRows.length} valid orders submitted
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="neutral" className="font-mono tabular-nums">
                  {rows.length} total
                </Badge>
                <Badge variant="success" className="font-mono tabular-nums">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {validRows.length} valid
                </Badge>
                {invalidCount > 0 && (
                  <Badge variant="error" className="font-mono tabular-nums">
                    <AlertCircle className="h-3 w-3" aria-hidden="true" />
                    {invalidCount} invalid
                  </Badge>
                )}
              </div>
            </div>

            {busy && (
              <div className="space-y-1.5">
                <div
                  role="progressbar"
                  aria-label="CSV submission progress"
                  aria-valuemin={0}
                  aria-valuemax={validRows.length}
                  aria-valuenow={processedCount}
                  className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
                >
                  <div
                    className="h-full bg-primary transition-transform duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="text-right font-mono text-xs tabular-nums text-text-muted">
                  {processedCount} / {validRows.length} processed ({progressPct}%)
                </p>
              </div>
            )}

            <div className="overflow-x-auto rounded-md border border-border">
              <Table aria-label="CSV order preview">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">Record</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Weight</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map(row => (
                    <TableRow key={row.key}>
                      <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                        #{row.line}
                      </TableCell>
                      <TableCell className="text-sm text-text">
                        <span className="font-medium">{row.fields.dropoff_city || '—'}</span>
                        {row.fields.dropoff_name && (
                          <span className="ml-2 text-xs text-text-muted">({row.fields.dropoff_name})</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                        {row.fields.weight_kg ? `${row.fields.weight_kg} kg` : '—'}
                      </TableCell>
                      <TableCell className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={row.validation || row.error ? 'error' : row.result ? 'success' : 'neutral'}>
                            {row.validation ? 'Invalid' : row.result ? 'Submitted' : row.error ? 'Failed' : 'Ready'}
                          </Badge>
                          {(row.validation || row.error || row.result || row.locationNote) && (
                            <span className="font-mono text-xs text-text-muted">
                              {row.validation || row.error || row.result || row.locationNote}
                            </span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                data-testid="batch-csv-submit-btn"
                disabled={busy || rows.every(row => row.result || row.validation)}
                onClick={async () => {
                  if (importing.current) return;
                  importing.current = true;
                  setBusy(true);
                  setRows(current => current.map(row => ({ ...row, error: undefined })));
                  let submitted = 0;
                  try {
                    for (const row of rows.filter(item => !item.result && !item.validation)) {
                      const contact = (prefix: 'pickup' | 'dropoff') => {
                        const latRaw = row.fields[`${prefix}_latitude`];
                        const lngRaw = row.fields[`${prefix}_longitude`];
                        const lat = latRaw ? Number(latRaw) : undefined;
                        const lng = lngRaw ? Number(lngRaw) : undefined;
                        return {
                          name: row.fields[`${prefix}_name`],
                          phone: normalizeSriLankanPhone(row.fields[`${prefix}_phone`]),
                          address_lines: [row.fields[`${prefix}_address`]],
                          city: row.fields[`${prefix}_city`],
                          postal_code: row.fields[`${prefix}_postal_code`] || '00100',
                          zone_id: normalizeZoneId(row.fields[`${prefix}_zone_id`]),
                          ...(hasCoordinates(lat, lng) ? { latitude: lat, longitude: lng } : {}),
                        };
                      };
                      let result: string | undefined;
                      let failure: string | undefined;
                      try {
                        const order = await portalRequest<{ tracking_number: string }>('/merchant/orders', {
                          method: 'POST',
                          token,
                          idempotencyKey: row.key,
                          body: {
                            merchant_reference: row.fields.merchant_reference,
                            service_level: 'STANDARD',
                            pickup: contact('pickup'),
                            dropoff: contact('dropoff'),
                            parcel: {
                              weight_kg: Number(row.fields.weight_kg),
                              length_cm: Number(row.fields.length_cm),
                              width_cm: Number(row.fields.width_cm),
                              height_cm: Number(row.fields.height_cm),
                              description: row.fields.description,
                            },
                          },
                        });
                        result = order?.tracking_number;
                        if (result) submitted++;
                        else failure = 'No tracking number returned. Retry this record.';
                      } catch (cause) {
                        failure = errorMessage(cause);
                      }
                      setRows(current => current.map(item => (item.key === row.key ? { ...item, result, error: failure } : item)));
                    }
                  } finally {
                    importing.current = false;
                    setBusy(false);
                    if (submitted) onComplete();
                  }
                }}
              >
                {busy ? 'Submitting…' : hasAttempted ? 'Retry unsuccessful orders' : 'Submit orders'}
              </Button>

              {hasAttempted && (
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      rows.some(row => !row.result && !row.validation) &&
                      !window.confirm('Clear this batch and its retry history? Check your order list before importing again.')
                    ) {
                      return;
                    }
                    if (fileInput.current) fileInput.current.value = '';
                    setRows([]);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear batch
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
