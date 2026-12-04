import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Key,
  Package,
  ShieldCheck,
  Store,
  TrendingUp,
  UploadCloud,
  Webhook,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { DashboardLayout } from './DashboardLayout';

const sampleWebhookLogs = [
  {
    id: 'deliv_01JMRCH001',
    event: 'parcel.delivered',
    status: 200,
    latencyMs: 142,
    timestamp: '10:42:18',
    payload: {
      event_id: 'evt_01JMRCH001',
      event_type: 'parcel.delivered',
      tracking_number: 'SD-20261117-00042',
      status: 'DELIVERED',
    },
  },
  {
    id: 'deliv_01JMRCH002',
    event: 'parcel.out_for_delivery',
    status: 200,
    latencyMs: 118,
    timestamp: '09:15:04',
    payload: {
      event_id: 'evt_01JMRCH002',
      event_type: 'parcel.out_for_delivery',
      tracking_number: 'SD-20261117-00041',
      status: 'OUT_FOR_DELIVERY',
    },
  },
];

export const MerchantDashboard: React.FC = () => {
  const [apiKeyCopied, setApiKeyCopied] = useState(false);
  const [secretVisible, setSecretVisible] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'BATCH' | 'API' | 'WEBHOOKS'>('BATCH');

  const demoSigningSecret = 'whsec_9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a';

  const copyKey = () => {
    void navigator.clipboard.writeText('sd_live_a1b2c3d4_9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c');
    setApiKeyCopied(true);
    setTimeout(() => setApiKeyCopied(false), 1200);
  };

  const copySecret = () => {
    void navigator.clipboard.writeText(demoSigningSecret);
    setSecretCopied(true);
    setTimeout(() => setSecretCopied(false), 1200);
  };

  return (
    <DashboardLayout
      activeRole="MERCHANT"
      title="B2B merchant logistics & shipping console"
      subtitle="Bulk order ingestion, API integration keys, webhook event configuration, and shipping analytics."
    >
      <section data-testid="merchant-dashboard" className="space-y-6">
        {/* Multi-Tenant Scoping Banner */}
        <Card className="border-border bg-surface">
          <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-primary-tint text-primary">
                <Store className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-sm font-semibold text-text">Colombo Tech Stores (Merchant account)</div>
                <div className="text-xs text-text-muted">
                  Tenant ID:{' '}
                  <code className="font-mono font-medium tabular-nums text-primary">
                    mrc_01HMERCHANTTENANT00001
                  </code>{' '}
                  · Verified commercial shipper
                </div>
              </div>
            </div>
            <Badge variant="success">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Multi-tenant isolation active
            </Badge>
          </CardContent>
        </Card>

        {/* 4 Stat Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-border bg-surface">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <div className="text-xs font-medium text-text-muted">Shipped this month</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">842 parcels</div>
                <div className="mt-1 flex items-center gap-1 text-xs text-status-success-ink">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="tabular-nums">+18.4% vs last month</span>
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-primary-tint text-primary">
                <Package className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-surface">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <div className="text-xs font-medium text-text-muted">In transit active</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-status-info-ink">54 orders</div>
                <div className="mt-1 text-xs text-text-muted">En route to customers</div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-status-info-border bg-status-info-bg text-status-info-ink">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-surface">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <div className="text-xs font-medium text-text-muted">Delivery success</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-status-success-ink">99.1%</div>
                <div className="mt-1 flex items-center gap-1 text-xs text-status-success-ink">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Top-tier merchant SLA</span>
                </div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-status-success-border bg-status-success-bg text-status-success-ink">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border bg-surface">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <div className="text-xs font-medium text-text-muted">Webhooks dispatched</div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-text">3,410</div>
                <div className="mt-1 font-mono text-xs tabular-nums text-text-muted">99.8% 200 OK delivery</div>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-surface-subtle text-text">
                <Webhook className="h-5 w-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Feature Tabs: Bulk Batch, API Keys, Webhooks */}
        <Card className="border-border bg-surface">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Merchant console sections">
              <Button
                type="button"
                role="tab"
                aria-selected={activeTab === 'BATCH'}
                variant={activeTab === 'BATCH' ? 'default' : 'outline'}
                size="sm"
                data-testid="merchant-batch-tab"
                onClick={() => setActiveTab('BATCH')}
              >
                Bulk batch CSV orders
              </Button>
              <Button
                type="button"
                role="tab"
                aria-selected={activeTab === 'API'}
                variant={activeTab === 'API' ? 'default' : 'outline'}
                size="sm"
                data-testid="merchant-api-keys-tab"
                onClick={() => setActiveTab('API')}
              >
                B2B API secret keys
              </Button>
              <Button
                type="button"
                role="tab"
                aria-selected={activeTab === 'WEBHOOKS'}
                variant={activeTab === 'WEBHOOKS' ? 'default' : 'outline'}
                size="sm"
                data-testid="merchant-webhooks-tab"
                onClick={() => setActiveTab('WEBHOOKS')}
              >
                Webhook events
              </Button>
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {activeTab === 'BATCH' && (
              <div data-testid="merchant-batch-panel" className="space-y-4">
                <div className="flex flex-col items-center justify-center space-y-2 rounded-md border border-dashed border-border-strong bg-surface-subtle p-6 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-primary">
                    <UploadCloud className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="text-sm font-medium text-text">
                    Drag and drop your batch shipment CSV file
                  </div>
                  <div className="font-mono text-xs text-text-muted">
                    Columns: recipient_name, phone, address_line1, city, weight_kg, service_level
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    data-testid="merchant-batch-browse-btn"
                  >
                    Browse CSV file
                  </Button>
                </div>

                <div className="overflow-x-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Batch ID</TableHead>
                        <TableHead>Uploaded</TableHead>
                        <TableHead>Parcels</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[
                        { id: 'batch_20261030_01', time: 'Today, 10:15 AM', count: '120 parcels', status: 'PROCESSED' },
                        { id: 'batch_20261029_02', time: 'Yesterday, 3:30 PM', count: '85 parcels', status: 'PROCESSED' },
                      ].map(b => (
                        <TableRow key={b.id} data-testid="merchant-batch-row" data-batch-id={b.id}>
                          <TableCell className="font-mono text-xs font-medium tabular-nums text-text">
                            {b.id}
                          </TableCell>
                          <TableCell className="text-xs text-text-muted">{b.time}</TableCell>
                          <TableCell className="font-mono text-xs tabular-nums text-text">{b.count}</TableCell>
                          <TableCell>
                            <Badge variant="success">{b.status}</Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            {activeTab === 'API' && (
              <div data-testid="merchant-api-keys-panel" className="space-y-4">
                <p className="text-sm text-text-muted">
                  Integrate your ERP, WooCommerce, or Shopify store directly via SwiftDrop REST APIs using API keys.
                </p>

                <Card className="border-border bg-surface-subtle">
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold text-text">
                        <Key className="h-4 w-4 text-primary" aria-hidden="true" />
                        Live production key
                      </CardTitle>
                      <Badge variant="outline" className="font-mono text-xs normal-case tracking-normal">
                        Header: X-API-Key
                      </Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Keep this credential server-side. Rotate immediately if exposed.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        data-testid="merchant-demo-api-key"
                        aria-label="Prototype API key example"
                        type="text"
                        readOnly
                        value="sd_live_a1b2c3d4_9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4c"
                        className="font-mono text-xs tabular-nums"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="merchant-demo-key-copy-btn"
                        onClick={copyKey}
                        className="shrink-0"
                      >
                        {apiKeyCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-status-success-ink" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy
                          </>
                        )}
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                      <span>Scopes:</span>
                      <Badge variant="neutral" className="font-mono text-xs normal-case tracking-normal">parcels:create</Badge>
                      <Badge variant="neutral" className="font-mono text-xs normal-case tracking-normal">parcels:read</Badge>
                      <Badge variant="neutral" className="font-mono text-xs normal-case tracking-normal">webhooks:manage</Badge>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === 'WEBHOOKS' && (
              <div data-testid="merchant-webhooks-panel" className="space-y-4">
                <p className="text-sm text-text-muted">
                  SwiftDrop automatically posts signed HTTP webhooks whenever parcel status changes.
                </p>

                <Card className="border-border bg-surface-subtle">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className="break-all font-mono text-xs font-semibold text-text">
                        https://vendor.com/api/swiftdrop/webhook
                      </code>
                      <Badge variant="success">Active</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                      <span>Subscribed events:</span>
                      {['PARCEL_PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'ATTEMPT_FAILED'].map(ev => (
                        <Badge key={ev} variant="outline" className="font-mono text-xs normal-case tracking-normal">
                          {ev}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-medium text-text">Signing secret (X-SwiftDrop-Signature · HMAC-SHA256)</div>
                        <code className="block truncate font-mono tabular-nums text-text-muted">
                          {secretVisible ? demoSigningSecret : 'whsec_••••••••••••••••••••••••••••••••'}
                        </code>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSecretVisible(v => !v)}
                        >
                          {secretVisible ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                          <span>{secretVisible ? 'Hide' : 'Reveal'}</span>
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={copySecret}>
                          {secretCopied ? (
                            <Check className="h-3.5 w-3.5 text-status-success-ink" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{secretCopied ? 'Copied' : 'Copy'}</span>
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-text">Recent delivery logs</h3>
                  <div className="space-y-2">
                    {sampleWebhookLogs.map(log => {
                      const isExpanded = expandedLogId === log.id;
                      return (
                        <div key={log.id} className="rounded-sm border border-border bg-surface p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="success" className="font-mono tabular-nums">
                                {log.status} OK
                              </Badge>
                              <span className="font-mono font-medium text-text">{log.event}</span>
                              <span className="font-mono tabular-nums text-text-muted">{log.latencyMs} ms</span>
                              <span className="font-mono tabular-nums text-text-muted">{log.timestamp}</span>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                            >
                              {isExpanded ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                              <span>Payload</span>
                            </Button>
                          </div>
                          {isExpanded && (
                            <pre className="mt-2 overflow-x-auto rounded-sm border border-chrome-line bg-chrome p-3 font-mono text-xs tabular-nums text-chrome-foreground">
                              <code>{JSON.stringify(log.payload, null, 2)}</code>
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </DashboardLayout>
  );
};
