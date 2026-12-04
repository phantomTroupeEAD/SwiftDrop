import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pencil,
  Printer,
  RotateCcw,
  UploadCloud,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Switch } from '@/shared/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table';
import { errorMessage, portalRequest } from './api';
import { PortalErrorMessage } from './PortalLayout';
import {
  hasCoordinates,
  isShortGoogleMapsUrl,
  parseGoogleMapsUrl,
  resolveGoogleMapsLink,
} from '@/shared/lib/google-maps';
import {
  createIdempotencyKey,
  normalizeSriLankanPhone,
  useMerchantProfile,
} from '@/features/merchant/merchantApi';
import { WaybillLabelSheet, type WaybillLabelItem } from '@/features/merchant/WaybillLabelSheet';

const columns = [
  'merchant_reference',
  'pickup_name', 'pickup_phone', 'pickup_address', 'pickup_city', 'pickup_postal_code', 'pickup_zone_id',
  'pickup_latitude', 'pickup_longitude', 'pickup_map_link',
  'dropoff_name', 'dropoff_phone', 'dropoff_address', 'dropoff_city', 'dropoff_postal_code', 'dropoff_zone_id',
  'dropoff_latitude', 'dropoff_longitude', 'dropoff_map_link',
  'weight_kg', 'length_cm', 'width_cm', 'height_cm', 'description',
] as const;

type Column = (typeof columns)[number];

const DROP_REQUIRED: Column[] = [
  'dropoff_name', 'dropoff_phone', 'dropoff_address', 'dropoff_city', 'dropoff_zone_id',
  'weight_kg', 'length_cm', 'width_cm', 'height_cm', 'description',
];

const PICKUP_REQUIRED: Column[] = [
  'pickup_name', 'pickup_phone', 'pickup_address', 'pickup_city', 'pickup_zone_id',
];

const HEADER_ALIASES: Record<string, Column> = {
  order_id: 'merchant_reference',
  order_number: 'merchant_reference',
  reference: 'merchant_reference',
  name: 'merchant_reference',
  shipping_name: 'dropoff_name',
  customer_name: 'dropoff_name',
  recipient_name: 'dropoff_name',
  recipient: 'dropoff_name',
  shipping_phone: 'dropoff_phone',
  customer_phone: 'dropoff_phone',
  phone: 'dropoff_phone',
  mobile: 'dropoff_phone',
  shipping_address1: 'dropoff_address',
  shipping_street: 'dropoff_address',
  address_line1: 'dropoff_address',
  address: 'dropoff_address',
  shipping_city: 'dropoff_city',
  city: 'dropoff_city',
  shipping_zip: 'dropoff_postal_code',
  postal_code: 'dropoff_postal_code',
  zip: 'dropoff_postal_code',
  zone: 'dropoff_zone_id',
  zone_id: 'dropoff_zone_id',
  weight: 'weight_kg',
  total_weight: 'weight_kg',
  item: 'description',
  items: 'description',
  product: 'description',
};

const MAPPING_STORAGE_KEY = 'swiftdrop-csv-column-map-v1';

type Row = {
  line: number;
  key: string;
  fields: Record<Column, string>;
  locationNote?: string;
  result?: string;
  error?: string;
  validation?: string;
};

const sampleTemplate = [
  columns.join(','),
  'ORD-1001,Colombo Tech Stores,0771234567,"42 Galle Road",Colombo,00300,ZONE_COLOMBO_03,,,,"Nimal Perera",0779876543,"12 Temple Road",Kandy,20000,ZONE_KANDY_01,,,,1.5,25,20,10,"Phone accessories"',
  'ORD-1002,Colombo Tech Stores,0771234567,"42 Galle Road",Colombo,00300,ZONE_COLOMBO_03,,,,"Sita Fernando",0715551234,"8 Beach Road",Negombo,11500,ZONE_NEGOMBO_01,,,,0.8,20,15,8,"Cotton shirt"',
].join('\r\n') + '\r\n';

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

function parseRawCsv(text: string): { headers: string[]; dataRows: string[][] } {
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
    else if (character === '"' || closed) throw new Error('Use double quotes to enclose fields that contain commas');
    else value += character;
  }
  if (quoted) throw new Error('A quoted CSV field is missing its closing quote');
  endRow();

  const rawHeader = rows.shift();
  if (!rawHeader) throw new Error('The CSV file is empty. Download the sample template to get started');
  while (rawHeader.length > 0 && rawHeader[rawHeader.length - 1] === '') rawHeader.pop();
  if (!rows.length || rows.length > 100) throw new Error('Upload between 1 and 100 orders at a time');
  return { headers: rawHeader, dataRows: rows };
}

function validateRowFields(fields: Record<Column, string>): string | undefined {
  const bounded = (val: string, max: number) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0.01 && n <= max;
  };
  const missing = [...PICKUP_REQUIRED, ...DROP_REQUIRED].filter((col) => !fields[col]);
  if (missing.length > 0) return `Missing: ${missing.join(', ')}`;
  if (![fields.pickup_phone, fields.dropoff_phone].every((p) => /^\+[1-9][0-9]{7,14}$/.test(p))) {
    return 'Enter valid Sri Lankan phone numbers (e.g. 077 123 4567)';
  }
  if (![fields.pickup_zone_id, fields.dropoff_zone_id].every((z) => /^ZONE_[A-Z0-9_]{2,27}$/.test(z))) {
    return 'Zone IDs must look like ZONE_COLOMBO_01';
  }
  if (
    (fields.pickup_postal_code && !/^\d{5}$/.test(fields.pickup_postal_code)) ||
    (fields.dropoff_postal_code && !/^\d{5}$/.test(fields.dropoff_postal_code))
  ) {
    return 'Postal codes must be 5 digits (e.g. 00100)';
  }
  if (!bounded(fields.weight_kg, 30)) return 'Weight must be 0.01 to 30 kg';
  if (![fields.length_cm, fields.width_cm, fields.height_cm].every((v) => bounded(v, 150))) {
    return 'Each dimension must be 0.01 to 150 cm';
  }
  const checkCoords = (latRaw: string, lngRaw: string, label: string) => {
    if (!latRaw && !lngRaw) return undefined;
    if (!latRaw || !lngRaw) return `${label} latitude and longitude must both be provided`;
    if (!hasCoordinates(Number(latRaw), Number(lngRaw))) return `${label} coordinates are invalid`;
    return undefined;
  };
  return (
    checkCoords(fields.pickup_latitude, fields.pickup_longitude, 'Pickup') ??
    checkCoords(fields.dropoff_latitude, fields.dropoff_longitude, 'Dropoff')
  );
}

export function MerchantOrderImport({ token, onComplete }: { token: string | null; onComplete: () => void }) {
  const profileQuery = useMerchantProfile(token);
  const [useDefaultPickup, setUseDefaultPickup] = useState(true);
  const [dragActive, setDragActive] = useState(false);

  const [rawCsv, setRawCsv] = useState<{ headers: string[]; dataRows: string[][] } | null>(null);
  const [columnMap, setColumnMap] = useState<Partial<Record<Column, number>>>({});
  const [needsMapping, setNeedsMapping] = useState(false);

  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingRow, setEditingRow] = useState<Row | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [labelItems, setLabelItems] = useState<WaybillLabelItem[]>([]);

  const importing = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const hasAttempted = rows.some((r) => r.result || r.error);
  const validRows = rows.filter((r) => !r.validation);
  const invalidCount = rows.length - validRows.length;
  const submittedRows = rows.filter((r) => Boolean(r.result));
  const failedRows = rows.filter((r) => Boolean(r.error) || Boolean(r.validation));
  const processedCount = rows.filter((r) => r.result || r.error).length;
  const progressPct = validRows.length > 0 ? Math.round((processedCount / validRows.length) * 100) : 0;

  const pickupDefaults = useMemo(() => {
    const p = profileQuery.data;
    if (!p) return null;
    const postal = p.address?.postal_code || '00100';
    return {
      pickup_name: p.business_name || '',
      pickup_phone: normalizeSriLankanPhone(p.contact_phone || ''),
      pickup_address: p.address?.line1 || '',
      pickup_city: p.address?.city || '',
      pickup_postal_code: postal,
      pickup_zone_id: 'ZONE_COLOMBO_01',
    };
  }, [profileQuery.data]);

  const buildRowsFromMapping = async (
    _headers: string[],
    dataRows: string[][],
    mapping: Partial<Record<Column, number>>,
  ) => {
    setLoading(true);
    try {
      const built = await Promise.all(
        dataRows.map(async (cells, index): Promise<Row> => {
          const line = index + 2;
          const raw = Object.fromEntries(
            columns.map((col) => {
              const idx = mapping[col];
              return [col, idx !== undefined ? (cells[idx] ?? '').trim() : ''];
            }),
          ) as Record<Column, string>;

          const fields: Record<Column, string> = {
            ...raw,
            pickup_name: raw.pickup_name || (useDefaultPickup ? pickupDefaults?.pickup_name ?? '' : ''),
            pickup_phone: normalizeSriLankanPhone(
              raw.pickup_phone || (useDefaultPickup ? pickupDefaults?.pickup_phone ?? '' : ''),
            ),
            pickup_address: raw.pickup_address || (useDefaultPickup ? pickupDefaults?.pickup_address ?? '' : ''),
            pickup_city: raw.pickup_city || (useDefaultPickup ? pickupDefaults?.pickup_city ?? '' : ''),
            pickup_postal_code: raw.pickup_postal_code || (useDefaultPickup ? pickupDefaults?.pickup_postal_code ?? '' : ''),
            pickup_zone_id: normalizeZoneId(
              raw.pickup_zone_id || (useDefaultPickup ? pickupDefaults?.pickup_zone_id ?? '' : ''),
            ),
            dropoff_phone: normalizeSriLankanPhone(raw.dropoff_phone),
            dropoff_zone_id: normalizeZoneId(raw.dropoff_zone_id),
            weight_kg: stripUnit(raw.weight_kg, 'kg') || '1',
            length_cm: stripUnit(raw.length_cm, 'cm') || '25',
            width_cm: stripUnit(raw.width_cm, 'cm') || '20',
            height_cm: stripUnit(raw.height_cm, 'cm') || '10',
            description: raw.description || 'Merchant parcel',
          };

          let locationNote: string | undefined;
          for (const prefix of ['pickup', 'dropoff'] as const) {
            const latKey = `${prefix}_latitude` as const;
            const lngKey = `${prefix}_longitude` as const;
            const linkKey = `${prefix}_map_link` as const;
            const link = fields[linkKey];
            if ((!fields[latKey] || !fields[lngKey]) && link) {
              const parsed = parseGoogleMapsUrl(link);
              if (parsed) {
                fields[latKey] = String(parsed.latitude);
                fields[lngKey] = String(parsed.longitude);
              } else if (isShortGoogleMapsUrl(link)) {
                try {
                  const coords = await resolveGoogleMapsLink(link, token);
                  fields[latKey] = String(coords.latitude);
                  fields[lngKey] = String(coords.longitude);
                } catch {
                  locationNote = 'Map link unresolved; using postal code fallback';
                }
              }
            }
          }

          return {
            line,
            key: createIdempotencyKey(),
            fields,
            locationNote,
            validation: validateRowFields(fields),
          };
        }),
      );
      setRows(built);
      setNeedsMapping(false);
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file: File) => {
    setRows([]);
    setError('');
    setRawCsv(null);
    setNeedsMapping(false);
    try {
      if (file.size > 256_000) throw new Error('Choose a CSV file smaller than 256 KB');
      const parsed = parseRawCsv((await file.text()).replace(/^\uFEFF/, ''));
      const savedMap = (() => {
        try {
          return JSON.parse(localStorage.getItem(MAPPING_STORAGE_KEY) || '{}') as Record<string, Column>;
        } catch {
          return {} as Record<string, Column>;
        }
      })();

      const autoMap: Partial<Record<Column, number>> = {};
      parsed.headers.forEach((header, idx) => {
        const norm = header.toLowerCase().replace(/[\s-]+/g, '_');
        if ((columns as readonly string[]).includes(norm)) {
          autoMap[norm as Column] = idx;
        } else if (savedMap[norm] && autoMap[savedMap[norm]] === undefined) {
          autoMap[savedMap[norm]] = idx;
        } else if (HEADER_ALIASES[norm] && autoMap[HEADER_ALIASES[norm]] === undefined) {
          autoMap[HEADER_ALIASES[norm]] = idx;
        }
      });

      const missingCore = ['dropoff_name', 'dropoff_phone', 'dropoff_address', 'dropoff_city', 'dropoff_zone_id'].filter(
        (col) => autoMap[col as Column] === undefined,
      );

      setRawCsv(parsed);
      setColumnMap(autoMap);

      if (missingCore.length > 0) {
        setNeedsMapping(true);
      } else {
        await buildRowsFromMapping(parsed.headers, parsed.dataRows, autoMap);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read this CSV file');
    }
  };

  const downloadResultsCsv = (items: Row[], filename: string) => {
    const outHeaders = ['line', 'merchant_reference', 'tracking_number', 'dropoff_name', 'dropoff_city', 'status', 'error'];
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csvLines = [
      outHeaders.join(','),
      ...items.map((r) =>
        [
          String(r.line),
          r.fields.merchant_reference,
          r.result ?? '',
          r.fields.dropoff_name,
          r.fields.dropoff_city,
          r.result ? 'CREATED' : r.validation ? 'INVALID' : 'FAILED',
          r.error ?? r.validation ?? '',
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Card className="rounded-xl border-border bg-surface">
        <CardHeader className="flex flex-col gap-3 border-b border-border-subtle sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="size-5 text-primary" strokeWidth={1.5} aria-hidden="true" />
              <CardTitle className="text-lg">Upload orders (CSV)</CardTitle>
            </div>
            <CardDescription id="csv-contract">
              Drop any Shopify, WooCommerce, or Excel CSV (1 to 100 orders)
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm" className="rounded-full px-4">
            <a
              download="swiftdrop-orders-template.csv"
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleTemplate)}`}
            >
              <Download className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
              Download sample CSV
            </a>
          </Button>
        </CardHeader>

        <CardContent className="space-y-5 pt-5">
          {profileQuery.data && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle px-4 py-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-text">Use my business address for pickup</p>
                <p className="text-xs text-text-muted">
                  Auto-fills pickup details from {profileQuery.data.business_name} if your CSV only has customer columns
                </p>
              </div>
              <Switch
                checked={useDefaultPickup}
                onCheckedChange={setUseDefaultPickup}
                aria-label="Use business address for pickup"
              />
            </div>
          )}

          {/* Drag-and-drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file && !loading && !busy && !hasAttempted) void handleFile(file);
            }}
            className={`rounded-xl border-2 border-dashed p-6 transition-colors ${
              dragActive
                ? 'border-primary bg-primary-tint'
                : 'border-border-strong bg-surface-subtle'
            }`}
          >
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
                  <UploadCloud className="size-5" strokeWidth={1.5} aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="merchant-csv-upload" className="text-sm font-medium text-text">
                    Drop your CSV file here or choose a file
                  </Label>
                  <p className="text-xs text-text-muted">
                    Comma, semicolon, or tab-separated · 1 to 100 orders · Max 256 KB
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
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
            </div>
          </div>

          <PortalErrorMessage message={error} />

          {loading && (
            <p role="status" className="text-sm text-text-muted">
              Reading CSV and checking addresses
            </p>
          )}

          {/* Smart Column Mapper */}
          {needsMapping && rawCsv && (
            <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-text">Match your spreadsheet columns</p>
                <p className="text-xs text-text-muted">
                  Tell us which columns in your CSV match SwiftDrop&apos;s customer fields. We&apos;ll remember this for next time
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(['dropoff_name', 'dropoff_phone', 'dropoff_address', 'dropoff_city', 'dropoff_zone_id', 'weight_kg', 'merchant_reference'] as Column[]).map((col) => (
                  <div key={col} className="space-y-1">
                    <Label className="text-xs">{col.replace(/_/g, ' ')}</Label>
                    <NativeSelect
                      value={columnMap[col] !== undefined ? String(columnMap[col]) : ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setColumnMap((prev) => ({
                          ...prev,
                          [col]: val === '' ? undefined : Number(val),
                        }));
                      }}
                    >
                      <option value="">Not in file</option>
                      {rawCsv.headers.map((h, idx) => (
                        <option key={`${h}-${idx}`} value={String(idx)}>
                          {h}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  try {
                    const nextStore: Record<string, Column> = {};
                    Object.entries(columnMap).forEach(([col, idx]) => {
                      if (idx !== undefined && rawCsv.headers[idx]) {
                        const norm = rawCsv.headers[idx].toLowerCase().replace(/[\s-]+/g, '_');
                        nextStore[norm] = col as Column;
                      }
                    });
                    localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(nextStore));
                  } catch {
                    // ignore storage errors
                  }
                  void buildRowsFromMapping(rawCsv.headers, rawCsv.dataRows, columnMap);
                }}
              >
                Preview orders
              </Button>
            </div>
          )}

          {/* Preview & Submission Table */}
          {rows.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs">
                <p role="status" className="font-medium text-text tabular-nums">
                  {submittedRows.length} of {validRows.length} valid orders submitted
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral" className="font-mono tabular-nums">
                    {rows.length} total
                  </Badge>
                  <Badge variant="success" className="font-mono tabular-nums">
                    <CheckCircle2 className="size-3" strokeWidth={1.5} aria-hidden="true" />
                    {validRows.length} valid
                  </Badge>
                  {invalidCount > 0 && (
                    <Badge variant="error" className="font-mono tabular-nums">
                      <AlertCircle className="size-3" strokeWidth={1.5} aria-hidden="true" />
                      {invalidCount} need fixing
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
                    {processedCount} / {validRows.length} ({progressPct}%)
                  </p>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-border">
                <Table aria-label="CSV order preview">
                  <TableHeader>
                    <TableRow className="bg-surface-subtle">
                      <TableHead className="w-16">Row</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Weight</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.key}>
                        <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                          #{row.line}
                        </TableCell>
                        <TableCell className="text-sm text-text">
                          <span className="font-medium">{row.fields.dropoff_name || '—'}</span>
                          {row.fields.dropoff_city && (
                            <span className="ml-2 text-xs text-text-muted">{row.fields.dropoff_city}</span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                          {row.fields.weight_kg ? `${row.fields.weight_kg} kg` : '—'}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={row.validation || row.error ? 'error' : row.result ? 'success' : 'neutral'}>
                              {row.validation ? 'Needs fix' : row.result ? 'Submitted' : row.error ? 'Failed' : 'Ready'}
                            </Badge>
                            {(row.validation || row.error || row.result || row.locationNote) && (
                              <span className="font-mono text-xs text-text-muted">
                                {row.validation || row.error || row.result || row.locationNote}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          {!row.result && !busy && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 gap-1 px-2 text-xs"
                              onClick={() => setEditingRow(row)}
                            >
                              <Pencil className="size-3" strokeWidth={1.5} />
                              Fix
                            </Button>
                          )}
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
                  disabled={busy || rows.every((r) => r.result || r.validation)}
                  onClick={async () => {
                    if (importing.current) return;
                    importing.current = true;
                    setBusy(true);
                    setRows((current) => current.map((r) => ({ ...r, error: undefined })));
                    let submitted = 0;
                    const pendingRows = rows.filter((item) => !item.result && !item.validation);
                    const CONCURRENCY = 5;
                    try {
                      for (let i = 0; i < pendingRows.length; i += CONCURRENCY) {
                        const chunk = pendingRows.slice(i, i + CONCURRENCY);
                        await Promise.all(
                          chunk.map(async (row) => {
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
                                  merchant_reference: row.fields.merchant_reference || undefined,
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
                              else failure = 'No tracking number returned';
                            } catch (cause) {
                              failure = errorMessage(cause);
                            }
                            setRows((current) =>
                              current.map((item) => (item.key === row.key ? { ...item, result, error: failure } : item)),
                            );
                          }),
                        );
                      }
                    } finally {
                      importing.current = false;
                      setBusy(false);
                      if (submitted) onComplete();
                    }
                  }}
                >
                  {busy ? 'Submitting' : hasAttempted ? 'Retry failed orders' : 'Submit orders'}
                </Button>

                {submittedRows.length > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() =>
                        setLabelItems(
                          submittedRows.map((r) => ({
                            trackingNumber: r.result!,
                            merchantReference: r.fields.merchant_reference,
                            serviceLevel: 'STANDARD',
                            pickupName: r.fields.pickup_name,
                            pickupPhone: r.fields.pickup_phone,
                            pickupCity: r.fields.pickup_city,
                            pickupPostal: r.fields.pickup_postal_code,
                            dropoffName: r.fields.dropoff_name,
                            dropoffPhone: r.fields.dropoff_phone,
                            dropoffAddress: r.fields.dropoff_address,
                            dropoffCity: r.fields.dropoff_city,
                            dropoffPostal: r.fields.dropoff_postal_code,
                            dropoffZoneId: r.fields.dropoff_zone_id,
                            weightKg: Number(r.fields.weight_kg),
                          })),
                        )
                      }
                    >
                      <Printer className="size-4" strokeWidth={1.5} />
                      Print labels ({submittedRows.length})
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-1.5"
                      onClick={() => downloadResultsCsv(rows, 'swiftdrop-import-results.csv')}
                    >
                      <Download className="size-4" strokeWidth={1.5} />
                      Download results CSV
                    </Button>
                  </>
                )}

                {hasAttempted && failedRows.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="gap-1.5"
                    onClick={() => downloadResultsCsv(failedRows, 'swiftdrop-failed-rows.csv')}
                  >
                    Download failed rows
                  </Button>
                )}

                {hasAttempted && (
                  <Button
                    variant="outline"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (rows.some((r) => !r.result && !r.validation)) {
                        setConfirmClearOpen(true);
                        return;
                      }
                      if (fileInput.current) fileInput.current.value = '';
                      setRows([]);
                    }}
                  >
                    <RotateCcw className="size-3.5" strokeWidth={1.5} aria-hidden="true" />
                    Clear batch
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Inline Row Fix Dialog */}
      {editingRow && (
        <Dialog open onOpenChange={(open) => { if (!open) setEditingRow(null); }}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Fix row #{editingRow.line}</DialogTitle>
              <DialogDescription>
                {editingRow.validation || editingRow.error || 'Update customer or parcel details'}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Customer name</Label>
                <Input
                  value={editingRow.fields.dropoff_name}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      fields: { ...editingRow.fields, dropoff_name: e.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Customer phone</Label>
                <Input
                  value={editingRow.fields.dropoff_phone}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      fields: { ...editingRow.fields, dropoff_phone: e.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Delivery address</Label>
                <Input
                  value={editingRow.fields.dropoff_address}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      fields: { ...editingRow.fields, dropoff_address: e.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>City</Label>
                <Input
                  value={editingRow.fields.dropoff_city}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      fields: { ...editingRow.fields, dropoff_city: e.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Zone ID</Label>
                <Input
                  value={editingRow.fields.dropoff_zone_id}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      fields: { ...editingRow.fields, dropoff_zone_id: e.target.value },
                    })
                  }
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label>Weight (kg)</Label>
                <Input
                  value={editingRow.fields.weight_kg}
                  onChange={(e) =>
                    setEditingRow({
                      ...editingRow,
                      fields: { ...editingRow.fields, weight_kg: e.target.value },
                    })
                  }
                  className="font-mono"
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setEditingRow(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  const updatedFields: Record<Column, string> = {
                    ...editingRow.fields,
                    dropoff_phone: normalizeSriLankanPhone(editingRow.fields.dropoff_phone),
                    dropoff_zone_id: normalizeZoneId(editingRow.fields.dropoff_zone_id),
                  };
                  const validation = validateRowFields(updatedFields);
                  setRows((current) =>
                    current.map((r) =>
                      r.key === editingRow.key
                        ? { ...r, fields: updatedFields, validation, error: undefined }
                        : r,
                    ),
                  );
                  setEditingRow(null);
                }}
              >
                Save row
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Clear Batch Confirmation Dialog */}
      <Dialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Clear this upload batch?</DialogTitle>
            <DialogDescription>
              Some rows were not submitted yet. Check your Orders list before uploading again
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmClearOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmClearOpen(false);
                if (fileInput.current) fileInput.current.value = '';
                setRows([]);
              }}
            >
              Clear batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {labelItems.length > 0 && (
        <WaybillLabelSheet labels={labelItems} onClose={() => setLabelItems([])} />
      )}
    </>
  );
}
