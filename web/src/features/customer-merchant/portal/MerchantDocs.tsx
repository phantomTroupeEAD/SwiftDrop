import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileSpreadsheet,
  Key,
  Package,
  ShieldCheck,
  Terminal,
  Webhook,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@/shared/components/ui/tabs';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/shared/components/ui/table';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/shared/components/ui/accordion';
import { MerchantDevelopersLayout } from '@/features/merchant/MerchantDevelopersLayout';

interface CodeBlockProps {
  code: string;
  language?: string;
  testId?: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ code, language = 'text', testId }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Fallback if clipboard API is unavailable
    }
  };

  return (
    <div className="relative my-3 overflow-hidden rounded-md border border-chrome-line bg-chrome text-chrome-foreground">
      <div className="flex items-center justify-between border-b border-chrome-line px-3.5 py-2 font-mono text-xs text-chrome-muted">
        <span>{language}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-xs text-chrome-foreground hover:bg-chrome-hover hover:text-chrome-foreground"
          onClick={handleCopy}
          data-testid={testId || 'code-copy-btn'}
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-chrome-accent" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </Button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed tabular-nums text-chrome-foreground">
        <code>{code}</code>
      </pre>
      {copied && <span role="status" className="sr-only">Code copied to clipboard</span>}
    </div>
  );
};

const tocSections = [
  { id: 'authentication', label: '1. Authentication' },
  { id: 'orders-api', label: '2. B2B parcel orders' },
  { id: 'csv-import', label: '3. Bulk CSV import' },
  { id: 'webhooks', label: '4. Webhooks' },
  { id: 'error-codes', label: '5. Error reference' },
];

export const MerchantDocs: React.FC = () => {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://api.swiftdrop.local';
  const apiBase = `${origin}/api/v1`;

  const curlAuthSnippet = `curl -X GET "${apiBase}/merchants/me" \\
  -H "X-API-Key: sd_live_01HMERCH_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" \\
  -H "Accept: application/json"`;

  const nodeAuthSnippet = `const response = await fetch("${apiBase}/merchants/me", {
  method: "GET",
  headers: {
    "X-API-Key": "sd_live_01HMERCH_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "Accept": "application/json"
  }
});
const profile = await response.json();
console.log("Merchant:", profile.data.business_name);`;

  const pythonAuthSnippet = `import requests

url = "${apiBase}/merchants/me"
headers = {
    "X-API-Key": "sd_live_01HMERCH_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "Accept": "application/json"
}

response = requests.get(url, headers=headers)
print(response.json())`;

  const orderPayload = `{
  "merchant_reference": "ORD-2026-98214",
  "service_level": "EXPRESS",
  "pickup": {
    "name": "Colombo Tech Stores",
    "phone": "+94770000004",
    "address": "42 Galle Road",
    "city": "Colombo",
    "postal_code": "00300",
    "latitude": 6.9068,
    "longitude": 79.8524
  },
  "dropoff": {
    "name": "Nimal Fernando",
    "phone": "+94770000005",
    "address": "12 Peradeniya Road",
    "city": "Kandy",
    "postal_code": "20000",
    "latitude": 7.2906,
    "longitude": 80.6337
  },
  "parcel": {
    "weight_kg": 1.75,
    "description": "Electronics & Accessories"
  }
}`;

  const curlOrderSnippet = `curl -X POST "${apiBase}/merchant/orders" \\
  -H "X-API-Key: sd_live_01HMERCH_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '${orderPayload.replace(/\n/g, '')}'`;

  const nodeOrderSnippet = `import { randomUUID } from "crypto";

const payload = ${orderPayload};

const response = await fetch("${apiBase}/merchant/orders", {
  method: "POST",
  headers: {
    "X-API-Key": "sd_live_01HMERCH_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "Idempotency-Key": randomUUID(),
    "Content-Type": "application/json"
  },
  body: JSON.stringify(payload)
});

const result = await response.json();
console.log("Tracking Number:", result.data.tracking_number);`;

  const pythonOrderSnippet = `import uuid
import requests

payload = ${orderPayload}

headers = {
    "X-API-Key": "sd_live_01HMERCH_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "Idempotency-Key": str(uuid.uuid4()),
    "Content-Type": "application/json"
}

response = requests.post("${apiBase}/merchant/orders", json=payload, headers=headers)
print("Tracking:", response.json()["data"]["tracking_number"])`;

  const webhookVerifyNode = `import crypto from "crypto";

function verifyWebhookSignature(payloadBody, receivedSignature, secret) {
  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(payloadBody, "utf8")
    .digest("hex");
  return crypto.timingSafeEqual(
    Buffer.from(receivedSignature),
    Buffer.from(expectedSignature)
  );
}`;

  const webhookVerifyPython = `import hmac
import hashlib

def verify_webhook_signature(payload_bytes, received_signature, secret):
    expected = hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()
    return hmac.compare_digest(received_signature, expected)`;

  const webhookPayloadSample = `{
  "event_id": "evt_01HMERCH00000000000001",
  "event_type": "parcel.delivered",
  "occurred_at": "2026-11-17T18:45:00Z",
  "payload": {
    "parcel_id": "018f4a7c-1004-7000-8000-000000000004",
    "tracking_number": "SD-20261117-00042",
    "merchant_reference": "ORD-2026-98214",
    "status": "DELIVERED",
    "recipient_name": "Nimal Fernando",
    "delivered_at": "2026-11-17T18:44:52Z"
  }
}`;

  const csvTemplateHeader =
    'merchant_reference,pickup_name,pickup_phone,pickup_address,pickup_city,pickup_postal_code,pickup_zone_id,pickup_latitude,pickup_longitude,pickup_map_link,dropoff_name,dropoff_phone,dropoff_address,dropoff_city,dropoff_postal_code,dropoff_zone_id,dropoff_latitude,dropoff_longitude,dropoff_map_link,weight_kg,length_cm,width_cm,height_cm,description\r\n';

  const sampleCsvData = `merchant_reference,pickup_name,pickup_phone,pickup_address,pickup_city,pickup_zone_id,dropoff_name,dropoff_phone,dropoff_address,dropoff_city,dropoff_zone_id,weight_kg,length_cm,width_cm,height_cm,description
"ORD-2026-1001","Colombo Tech Stores","+94770000004","42, Galle Road","Colombo","LK-11","Nimal Fernando","+94770000005","12, Peradeniya Road","Kandy","LK-21","1.50","25.0","15.0","10.0","Electronics - Wireless Keyboard"
"ORD-2026-1002","Colombo Tech Stores","+94770000004","42, Galle Road","Colombo","LK-11","Sunil Jayasinghe","+94771234567","88, Main Street","Galle","LK-31","0.75","30.0","20.0","5.0","Apparel - Cotton Shirts"
"ORD-2026-1003","Colombo Tech Stores","+94770000004","42, Galle Road","Colombo","LK-11","Anoma Perera","+94719876543","5, Temple Road","Kurunegala","LK-61","3.20","40.0","30.0","20.0","Home Appliances - Electric Kettle"`;

  return (
    <MerchantDevelopersLayout
      title="API docs"
      subtitle="Code examples for connecting your store or ERP to SwiftDrop"
    >
      <div
        className="grid gap-6 lg:grid-cols-[220px_1fr] lg:items-start"
        data-testid="merchant-docs-container"
      >
        {/* Left Sticky TOC (Desktop) */}
        <aside className="hidden lg:sticky lg:top-6 lg:block">
          <Card className="border-border bg-surface">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <Terminal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Reference sections
              </CardTitle>
            </CardHeader>
            <CardContent className="p-2 pt-0">
              <nav aria-label="API documentation sections" className="flex flex-col gap-0.5">
                {tocSections.map(item => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="rounded-sm px-2.5 py-2 text-xs font-medium text-text-muted transition-colors hover:bg-surface-subtle hover:text-text"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </CardContent>
          </Card>
        </aside>

        {/* Right Content Column */}
        <div className="min-w-0 space-y-6">
          {/* Overview Section */}
          <Card className="border-border bg-surface">
            <CardHeader>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Badge variant="success">Production &amp; Sandbox</Badge>
                <Badge variant="outline">HTTPS REST</Badge>
                <Badge variant="outline">JSON payloads</Badge>
                <Badge variant="secondary">Idempotency supported</Badge>
              </div>
              <CardTitle className="text-xl">Overview &amp; quickstart</CardTitle>
              <CardDescription>
                Connect your storefront, automate parcel bookings, and subscribe to real-time delivery status updates.
                This guide details HTTP endpoints, authentication headers, request schemas, and HMAC webhook verification.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {tocSections.map(item => (
                  <Button key={item.id} asChild variant="outline" size="sm">
                    <a href={`#${item.id}`}>{item.label}</a>
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Section 1: Authentication */}
          <Card id="authentication" className="scroll-mt-6 border-border bg-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Key className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle className="text-lg">1. Authentication &amp; API keys</CardTitle>
              </div>
              <CardDescription>
                Authenticate programmatic B2B API calls using high-entropy API credentials in the{' '}
                <code className="rounded-sm border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-text">
                  X-API-Key
                </code>{' '}
                request header.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 rounded-md border border-border bg-surface-subtle p-3.5">
                <div className="flex items-center gap-2 text-sm font-medium text-text">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Security guidelines</span>
                </div>
                <ul className="list-inside list-disc space-y-1 pl-1 text-xs text-text-muted">
                  <li>Keep API keys server-side; never expose them in client web apps or public repositories.</li>
                  <li>
                    Do not pass API keys in query parameters (<code className="font-mono">?api_key=</code>); SwiftDrop
                    rejects them for security.
                  </li>
                  <li>
                    Send either <code className="font-mono">X-API-Key</code> or{' '}
                    <code className="font-mono">Authorization: Bearer</code>, never both (triggers{' '}
                    <code className="font-mono">400 AMBIGUOUS_CREDENTIALS</code>).
                  </li>
                  <li>
                    Each key possesses explicit scopes: <code className="font-mono">parcels:create</code> and{' '}
                    <code className="font-mono">parcels:read</code>.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Verify your API credentials</h3>
                <Tabs defaultValue="curl" className="w-full">
                  <TabsList>
                    <TabsTrigger value="curl">cURL</TabsTrigger>
                    <TabsTrigger value="node">Node.js</TabsTrigger>
                    <TabsTrigger value="python">Python</TabsTrigger>
                  </TabsList>
                  <TabsContent value="curl">
                    <CodeBlock code={curlAuthSnippet} language="bash" testId="auth-curl-code" />
                  </TabsContent>
                  <TabsContent value="node">
                    <CodeBlock code={nodeAuthSnippet} language="javascript" testId="auth-node-code" />
                  </TabsContent>
                  <TabsContent value="python">
                    <CodeBlock code={pythonAuthSnippet} language="python" testId="auth-python-code" />
                  </TabsContent>
                </Tabs>
              </div>
            </CardContent>
          </Card>

          {/* Section 2: B2B Order Creation */}
          <Card id="orders-api" className="scroll-mt-6 border-border bg-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle className="text-lg">2. B2B parcel order creation</CardTitle>
              </div>
              <CardDescription>
                Book parcel shipments programmatically from your inventory or order management system.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-surface-subtle px-3 py-2 font-mono text-xs">
                <Badge variant="default">POST</Badge>
                <span className="break-all text-text">{apiBase}/merchant/orders</span>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Required headers</h3>
                <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="Order headers table">
                  <Table aria-label="Order headers">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Header</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Description</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell className="font-mono text-xs">X-API-Key</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell>
                          Your active merchant API key with <code className="font-mono">parcels:create</code> scope.
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">Idempotency-Key</TableCell>
                        <TableCell>UUID</TableCell>
                        <TableCell>
                          A unique UUID v4. Protects against duplicate billing or duplicate bookings on network retries.
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">Content-Type</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell>
                          <code className="font-mono">application/json</code>
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Request payload schema</h3>
                <Accordion type="single" collapsible className="w-full">
                  <AccordionItem value="schema-details">
                    <AccordionTrigger className="text-xs">View payload parameter definitions</AccordionTrigger>
                    <AccordionContent>
                      <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="Payload schema table">
                        <Table aria-label="Payload schema">
                          <TableHeader>
                            <TableRow>
                              <TableHead>Field</TableHead>
                              <TableHead>Type</TableHead>
                              <TableHead>Required</TableHead>
                              <TableHead>Validation rule</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            <TableRow>
                              <TableCell className="font-mono text-xs">merchant_reference</TableCell>
                              <TableCell>string</TableCell>
                              <TableCell>Optional</TableCell>
                              <TableCell>Your internal order number (e.g. ORD-98214).</TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="font-mono text-xs">service_level</TableCell>
                              <TableCell>string</TableCell>
                              <TableCell>Optional</TableCell>
                              <TableCell>
                                <code className="font-mono">STANDARD</code> or <code className="font-mono">EXPRESS</code>.
                              </TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="font-mono text-xs">pickup</TableCell>
                              <TableCell>object</TableCell>
                              <TableCell>Required</TableCell>
                              <TableCell>
                                Requires <code className="font-mono">name</code>, <code className="font-mono">phone</code>,{' '}
                                <code className="font-mono">address</code>, <code className="font-mono">city</code>.
                              </TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="font-mono text-xs">dropoff</TableCell>
                              <TableCell>object</TableCell>
                              <TableCell>Required</TableCell>
                              <TableCell>
                                Requires <code className="font-mono">name</code>, <code className="font-mono">phone</code>,{' '}
                                <code className="font-mono">address</code>, <code className="font-mono">city</code>.
                              </TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="font-mono text-xs">pickup.latitude / longitude</TableCell>
                              <TableCell>number</TableCell>
                              <TableCell>Optional</TableCell>
                              <TableCell>
                                Paired WGS84 coordinates (<code className="font-mono">-90..90</code>,{' '}
                                <code className="font-mono">-180..180</code>).
                              </TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="font-mono text-xs">dropoff.latitude / longitude</TableCell>
                              <TableCell>number</TableCell>
                              <TableCell>Optional</TableCell>
                              <TableCell>
                                Paired WGS84 coordinates (<code className="font-mono">-90..90</code>,{' '}
                                <code className="font-mono">-180..180</code>).
                              </TableCell>
                            </TableRow>
                            <TableRow>
                              <TableCell className="font-mono text-xs">parcel.weight_kg</TableCell>
                              <TableCell>number</TableCell>
                              <TableCell>Required</TableCell>
                              <TableCell>Positive decimal in kilograms (must be &gt; 0).</TableCell>
                            </TableRow>
                          </TableBody>
                        </Table>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Code example</h3>
                <Tabs defaultValue="curl" className="w-full">
                  <TabsList>
                    <TabsTrigger value="curl">cURL</TabsTrigger>
                    <TabsTrigger value="node">Node.js</TabsTrigger>
                    <TabsTrigger value="python">Python</TabsTrigger>
                  </TabsList>
                  <TabsContent value="curl">
                    <CodeBlock code={curlOrderSnippet} language="bash" testId="order-curl-code" />
                  </TabsContent>
                  <TabsContent value="node">
                    <CodeBlock code={nodeOrderSnippet} language="javascript" testId="order-node-code" />
                  </TabsContent>
                  <TabsContent value="python">
                    <CodeBlock code={pythonOrderSnippet} language="python" testId="order-python-code" />
                  </TabsContent>
                </Tabs>
              </div>

              <div className="space-y-1 rounded-md border border-border bg-surface-subtle p-3.5 text-xs">
                <span className="font-medium text-text">Idempotency &amp; replay guarantee</span>
                <p className="text-text-muted">
                  If a request fails due to network timeout, you can safely re-send the exact same payload with the original{' '}
                  <code className="font-mono">Idempotency-Key</code>. SwiftDrop detects the key and returns the cached
                  parcel result with header <code className="font-mono">Idempotent-Replay: true</code> without
                  double-billing.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Section 3: Bulk CSV Order Ingestion */}
          <Card id="csv-import" className="scroll-mt-6 border-border bg-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle className="text-lg">3. Bulk CSV order ingestion</CardTitle>
              </div>
              <CardDescription>
                Batch-upload multiple parcel shipments using UTF-8 comma-separated files directly via the{' '}
                <strong>Bulk CSV order import</strong> panel or automated warehouse exports.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">UTF-8 CSV</Badge>
                <Badge variant="outline">1 – 100 orders / batch</Badge>
                <Badge variant="outline">Max 256 KB</Badge>
                <Badge variant="secondary">Double-quote escaped</Badge>
              </div>

              <div className="space-y-2 rounded-md border border-border bg-surface-subtle p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-text">Specification &amp; rules</span>
                  <a
                    download="swiftdrop-orders-template.csv"
                    href={`data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplateHeader)}`}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Download CSV template
                  </a>
                </div>
                <ul className="list-inside list-disc space-y-1 pl-1 text-xs text-text-muted">
                  <li>
                    Header row must include the 15 required columns. Optional columns (
                    <code className="font-mono">merchant_reference</code>, <code className="font-mono">*_postal_code</code>
                    , <code className="font-mono">*_latitude</code>, <code className="font-mono">*_longitude</code>,{' '}
                    <code className="font-mono">*_map_link</code>) may be included in any order or omitted.
                  </li>
                  <li>
                    Google Maps links in <code className="font-mono">pickup_map_link</code> /{' '}
                    <code className="font-mono">dropoff_map_link</code> are resolved during CSV preview with automatic
                    fallback to postal code if omitted or unresolved.
                  </li>
                  <li>
                    Enclose values containing commas (e.g. street addresses) in double quotes:{' '}
                    <code className="font-mono">&quot;42, Galle Road&quot;</code>.
                  </li>
                  <li>
                    Phone numbers must follow E.164 international format:{' '}
                    <code className="font-mono">+94771234567</code>.
                  </li>
                  <li>
                    Weight must be between <code className="font-mono">0.01</code> and{' '}
                    <code className="font-mono">30.00</code> kg; parcel dimensions must be between{' '}
                    <code className="font-mono">0.01</code> and <code className="font-mono">150.00</code> cm.
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">CSV column schema reference</h3>
                <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="CSV columns reference table">
                  <Table aria-label="CSV column reference">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Index</TableHead>
                        <TableHead>Column name</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Required</TableHead>
                        <TableHead>Description &amp; example</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">1</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">merchant_reference</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="outline">Optional</Badge></TableCell>
                        <TableCell>Internal tracking or invoice number (e.g. <code className="font-mono">ORD-2026-1001</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">2</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_name</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Warehouse contact or sender name (e.g. <code className="font-mono">Colombo Tech Stores</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">3</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_phone</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>E.164 phone format (e.g. <code className="font-mono">+94770000004</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">4</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_address</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Pickup street address. Quote if commas present (e.g. <code className="font-mono">&quot;42, Galle Road&quot;</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">5</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_city</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Pickup city (e.g. <code className="font-mono">Colombo</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">6</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_zone_id</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Origin dispatch zone identifier (e.g. <code className="font-mono">LK-11</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">7</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">dropoff_name</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Customer or recipient full name (e.g. <code className="font-mono">Nimal Fernando</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">8</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">dropoff_phone</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Recipient contact in E.164 format (e.g. <code className="font-mono">+94770000005</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">9</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">dropoff_address</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Destination delivery address (e.g. <code className="font-mono">&quot;12, Peradeniya Road&quot;</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">10</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">dropoff_city</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Destination municipality or city (e.g. <code className="font-mono">Kandy</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">11</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">dropoff_zone_id</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Destination dispatch zone identifier (e.g. <code className="font-mono">LK-21</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">12</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">weight_kg</TableCell>
                        <TableCell>Decimal</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Gross weight in kg, range <code className="font-mono">0.01</code> to <code className="font-mono">30.00</code> (e.g. <code className="font-mono">1.50</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">13</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">length_cm</TableCell>
                        <TableCell>Decimal</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Package length in cm, range <code className="font-mono">0.01</code> to <code className="font-mono">150.00</code> (e.g. <code className="font-mono">25.0</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">14</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">width_cm</TableCell>
                        <TableCell>Decimal</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Package width in cm, range <code className="font-mono">0.01</code> to <code className="font-mono">150.00</code> (e.g. <code className="font-mono">15.0</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">15</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">height_cm</TableCell>
                        <TableCell>Decimal</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Package height in cm, range <code className="font-mono">0.01</code> to <code className="font-mono">150.00</code> (e.g. <code className="font-mono">10.0</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">16</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">description</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="default">Required</Badge></TableCell>
                        <TableCell>Item contents summary (e.g. <code className="font-mono">Electronics - Wireless Keyboard</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">17–18</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_postal_code / dropoff_postal_code</TableCell>
                        <TableCell>String</TableCell>
                        <TableCell><Badge variant="outline">Optional</Badge></TableCell>
                        <TableCell>5-digit Sri Lankan postal code (e.g. <code className="font-mono">00300</code>). Defaults to <code className="font-mono">00100</code>.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">19–22</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_latitude / pickup_longitude / dropoff_latitude / dropoff_longitude</TableCell>
                        <TableCell>Decimal</TableCell>
                        <TableCell><Badge variant="outline">Optional</Badge></TableCell>
                        <TableCell>Paired WGS84 coordinates (e.g. <code className="font-mono">6.9271</code>, <code className="font-mono">79.8612</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">23–24</TableCell>
                        <TableCell className="font-mono text-xs font-semibold">pickup_map_link / dropoff_map_link</TableCell>
                        <TableCell>URL</TableCell>
                        <TableCell><Badge variant="outline">Optional</Badge></TableCell>
                        <TableCell>Google Maps URL or <code className="font-mono">maps.app.goo.gl</code> short link; resolved during CSV preview with fallback to postal code.</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Real e-commerce CSV batch example</h3>
                <p className="text-xs text-text-muted">
                  Copy this standard batch payload or save it as <code className="font-mono">orders.csv</code> to import
                  directly via the Merchant Portal.
                </p>
                <CodeBlock code={sampleCsvData} language="csv" testId="csv-sample-code" />
              </div>
            </CardContent>
          </Card>

          {/* Section 4: Webhooks & Delivery Events */}
          <Card id="webhooks" className="scroll-mt-6 border-border bg-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Webhook className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle className="text-lg">4. Webhook subscriptions &amp; event catalog</CardTitle>
              </div>
              <CardDescription>
                Receive instant HTTP callbacks whenever a parcel transitions across transit milestones. Register webhook
                endpoints in the <strong>Webhooks</strong> tab or via the API.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Supported lifecycle events</h3>
                <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="Webhook events table">
                  <Table aria-label="Webhook event catalog">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Event type</TableHead>
                        <TableHead>Description</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.created</TableCell>
                        <TableCell>Order ingested; parcel aggregate created in the system.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.picked_up</TableCell>
                        <TableCell>Courier has physically picked up the parcel from your location.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.in_transit</TableCell>
                        <TableCell>Parcel reached a regional distribution hub or sorting facility.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.out_for_delivery</TableCell>
                        <TableCell>Dispatched with courier for final-mile delivery.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.delivered</TableCell>
                        <TableCell>Successfully handed over to recipient with proof recorded.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.attempt_failed</TableCell>
                        <TableCell>Delivery attempt failed (e.g. recipient unavailable).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs">parcel.returned</TableCell>
                        <TableCell>Parcel returned to merchant after maximum attempts reached.</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Sample webhook payload</h3>
                <CodeBlock code={webhookPayloadSample} language="json" testId="webhook-payload-sample" />
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Verifying HMAC-SHA256 signatures</h3>
                <p className="text-xs text-text-muted">
                  Every webhook request includes an <code className="font-mono">X-SwiftDrop-Signature</code> header
                  generated using HMAC-SHA256 with your endpoint secret (<code className="font-mono">whsec_...</code>).
                </p>
                <Tabs defaultValue="node" className="w-full">
                  <TabsList>
                    <TabsTrigger value="node">Node.js</TabsTrigger>
                    <TabsTrigger value="python">Python</TabsTrigger>
                  </TabsList>
                  <TabsContent value="node">
                    <CodeBlock code={webhookVerifyNode} language="javascript" testId="verify-node-code" />
                  </TabsContent>
                  <TabsContent value="python">
                    <CodeBlock code={webhookVerifyPython} language="python" testId="verify-python-code" />
                  </TabsContent>
                </Tabs>
              </div>
            </CardContent>
          </Card>

          {/* Section 5: Error Handling */}
          <Card id="error-codes" className="scroll-mt-6 border-border bg-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle className="text-lg">5. Error reference &amp; status codes</CardTitle>
              </div>
              <CardDescription>
                SwiftDrop uses conventional HTTP response codes and a standard error JSON envelope for all semantic failures.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <CodeBlock
                code={`{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed.",
    "correlation_id": "req_01HMERCH00000000000001",
    "timestamp": "2026-11-17T18:30:00Z",
    "details": [
      { "field": "parcel.weight_kg", "issue": "pickup, dropoff and parcel.weight_kg > 0 are required" }
    ]
  }
}`}
                language="json"
                testId="error-envelope-sample"
              />

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-text">Status code reference</h3>
                <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="Error codes table">
                  <Table aria-label="Error code reference">
                    <TableHeader>
                      <TableRow>
                        <TableHead>HTTP</TableHead>
                        <TableHead>Error code</TableHead>
                        <TableHead>Cause &amp; resolution</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">400</TableCell>
                        <TableCell className="font-mono text-xs">AMBIGUOUS_CREDENTIALS</TableCell>
                        <TableCell>Sent both <code className="font-mono">X-API-Key</code> and Bearer token. Use only one.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">401</TableCell>
                        <TableCell className="font-mono text-xs">API_KEY_INVALID</TableCell>
                        <TableCell>API key hash or format is invalid. Check key prefix and secret.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">401</TableCell>
                        <TableCell className="font-mono text-xs">API_KEY_REVOKED / EXPIRED</TableCell>
                        <TableCell>Key has been revoked or expired. Create a new key in the API keys tab.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">403</TableCell>
                        <TableCell className="font-mono text-xs">MERCHANT_SCOPE_DENIED</TableCell>
                        <TableCell>API key lacks required scope (<code className="font-mono">parcels:create</code> or <code className="font-mono">parcels:read</code>).</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">403</TableCell>
                        <TableCell className="font-mono text-xs">MERCHANT_NOT_APPROVED</TableCell>
                        <TableCell>Merchant account is pending administrator review.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">409</TableCell>
                        <TableCell className="font-mono text-xs">IDEMPOTENCY_KEY_PAYLOAD_MISMATCH</TableCell>
                        <TableCell>An <code className="font-mono">Idempotency-Key</code> was reused with a different request payload.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">422</TableCell>
                        <TableCell className="font-mono text-xs">VALIDATION_FAILED</TableCell>
                        <TableCell>Missing required address fields or non-positive weight.</TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell className="font-mono text-xs tabular-nums">400 / 422</TableCell>
                        <TableCell className="font-mono text-xs">SSRF_PROHIBITED_URL</TableCell>
                        <TableCell>Webhook URL points to a loopback, internal private, or cloud metadata IP.</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </MerchantDevelopersLayout>
  );
};
