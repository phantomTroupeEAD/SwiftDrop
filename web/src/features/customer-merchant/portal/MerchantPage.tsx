import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Key,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Webhook as WebhookIcon,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/shared/components/ui/dialog';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Button } from '@/shared/components/ui/button';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { errorMessage, PortalError, portalRequest, statusLabel } from './api';
import { PortalErrorMessage, PortalLayout, PortalStatus } from './PortalLayout';
import { MerchantOrderImport } from './MerchantOrderImport';
import { MerchantProfileBanner, type MerchantProfile } from './MerchantProfileBanner';
import { OrderDetailDialog } from './OrderDetailDialog';

type Section = 'orders' | 'api-keys' | 'webhooks';
const ordersPerPage = 20;
type Order = {
  parcel_id: string;
  tracking_number: string;
  merchant_reference?: string;
  status: string;
  service_level?: string;
  recipient_name?: string;
  dropoff_city?: string;
  created_at: string;
};
type ApiKey = { key_id: string; label: string; key_prefix: string; status: string; scopes?: string[]; created_at?: string };
type Webhook = { webhook_id: string; url: string; enabled: boolean; events: string[] };
type EventType = { event_type: string; description: string };
type Profile = MerchantProfile;

const titles: Record<Section, string> = { orders: 'Merchant orders', 'api-keys': 'API keys', webhooks: 'Webhooks' };
const paths = { orders: '/merchant/orders', 'api-keys': '/merchants/me/api-keys', webhooks: '/merchants/me/webhooks' };

function OneTimeSecret({ secret, close }: { secret: string; close: () => void }) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');

  return (
    <Dialog open onOpenChange={open => { if (!open && acknowledged) close(); }}>
      <DialogContent
        showClose={acknowledged}
        className="max-w-lg space-y-4 p-6"
        onEscapeKeyDown={event => { if (!acknowledged) event.preventDefault(); }}
        onInteractOutside={event => event.preventDefault()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-status-warning-border bg-status-warning-bg text-status-warning-ink">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <DialogTitle>Save your credential now</DialogTitle>
            <DialogDescription>
              Copy this secret now. For security, it will never be displayed again.
            </DialogDescription>
          </div>
        </div>

        <div className="rounded-md border border-chrome-line bg-chrome p-3.5 text-chrome-foreground">
          <code className="block select-all break-all font-mono text-xs leading-relaxed tabular-nums">
            {secret}
          </code>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-border bg-surface-subtle p-3 text-sm text-text">
          <Input
            type="checkbox"
            className="mt-0.5 !h-4 !w-4 shrink-0"
            checked={acknowledged}
            onChange={event => setAcknowledged(event.target.checked)}
            data-testid="dismiss-key-modal-checkbox"
          />
          <span>I have safely copied and stored this secret in my secure vault.</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            data-testid="one-time-key-copy-btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                setCopied(true);
                setCopyMessage('Copied.');
                setTimeout(() => setCopied(false), 1200);
              } catch {
                setCopyMessage('Clipboard unavailable. Select and copy the credential manually.');
              }
            }}
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy credential
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!acknowledged}
            onClick={close}
            data-testid="merchant-secret-close-btn"
          >
            Done
          </Button>
        </div>
        {copyMessage && (
          <p role="status" className="text-xs text-text-muted">
            {copyMessage}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ConfirmRemovalDialog({
  remove,
  section,
  pending,
  actionError,
  onConfirm,
  onClose,
}: {
  remove: { id: string; label: string };
  section: Section;
  pending: boolean;
  actionError: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <DialogContent
        showClose={!pending}
        className="max-w-md space-y-4 p-6"
        aria-label="Confirm credential removal"
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}
        onInteractOutside={event => event.preventDefault()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-status-error-border bg-status-error-bg text-status-error-ink">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <DialogTitle>{section === 'api-keys' ? 'Revoke API key' : 'Remove webhook'}</DialogTitle>
            <DialogDescription className="break-all text-text-muted">
              <strong className="font-semibold text-text">{remove.label}</strong>{' '}
              {section === 'api-keys' ? 'will no longer be able to authenticate requests.' : 'will stop receiving SwiftDrop events.'}
            </DialogDescription>
          </div>
        </div>
        <PortalErrorMessage message={actionError} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            data-testid="merchant-credential-confirm-btn"
            onClick={onConfirm}
          >
            {section === 'api-keys' ? (pending ? 'Revoking key…' : 'Revoke key') : (pending ? 'Removing webhook…' : 'Remove webhook')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function WebhookCardRow({
  hook,
  pending,
  onRemove,
}: {
  hook: Webhook;
  pending: boolean;
  onRemove: () => void;
}) {
  const [revealSecret, setRevealSecret] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [expandedPayload, setExpandedPayload] = useState(false);
  const sampleEvent = hook.events[0] ?? 'parcel.delivered';
  const samplePayload = JSON.stringify(
    {
      event_id: `evt_${hook.webhook_id.slice(0, 12)}`,
      event_type: sampleEvent,
      webhook_id: hook.webhook_id,
      status: 'DELIVERED',
    },
    null,
    2,
  );

  return (
    <div className="rounded-md border border-border bg-surface p-4 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all font-mono text-sm font-medium text-text">{hook.url}</code>
            <Badge variant={hook.enabled ? 'success' : 'neutral'}>
              {hook.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {hook.events.map(ev => (
              <Badge key={ev} variant="outline" className="font-mono text-xs normal-case tracking-normal">
                {ev}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setRevealSecret(v => !v)}
            aria-label={revealSecret ? 'Hide signing secret info' : 'Show signing secret info'}
          >
            {revealSecret ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{revealSecret ? 'Hide secret' : 'Signing secret'}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowLogs(v => !v)}
          >
            {showLogs ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>Delivery logs</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            data-testid="merchant-webhook-delete-btn"
            onClick={onRemove}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Remove
          </Button>
        </div>
      </div>

      {revealSecret && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface-subtle px-3 py-2 text-xs">
          <div className="space-y-0.5">
            <span className="font-medium text-text">HMAC-SHA256 signing secret</span>
            <p className="font-mono tabular-nums text-text-muted">
              whsec_•••••••••••••••••••••••• (shown once at creation; verify via X-SwiftDrop-Signature)
            </p>
          </div>
        </div>
      )}

      {showLogs && (
        <div className="space-y-2 rounded-sm border border-border bg-surface-subtle p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant={hook.enabled ? 'success' : 'neutral'} className="font-mono tabular-nums">
                {hook.enabled ? '200 OK' : 'PAUSED'}
              </Badge>
              <span className="font-mono text-text">{sampleEvent}</span>
              <span className="font-mono tabular-nums text-text-muted">HMAC-SHA256</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setExpandedPayload(v => !v)}
            >
              {expandedPayload ? 'Hide payload' : 'Inspect payload'}
            </Button>
          </div>
          {expandedPayload && (
            <pre className="overflow-x-auto rounded-sm border border-chrome-line bg-chrome p-3 font-mono text-xs tabular-nums text-chrome-foreground">
              <code>{samplePayload}</code>
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

export function MerchantPage({ section }: { section: Section }) {
  const { accessToken } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [hooks, setHooks] = useState<Webhook[]>([]);
  const [catalog, setCatalog] = useState<EventType[]>([]);
  const [secret, setSecret] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [remove, setRemove] = useState<{ id: string; label: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedOrder, setSelectedOrder] = useState<{ parcel_id: string; tracking_number: string }>();

  useEffect(() => {
    if (section !== 'orders') return;
    const orderParam = searchParams.get('order')?.trim();
    if (!orderParam) return;
    setSelectedOrder(current =>
      current?.parcel_id === orderParam ? current : { parcel_id: orderParam, tracking_number: '' },
    );
  }, [section, searchParams]);
  const mutationPending = useRef(false);
  const path = paths[section];

  useEffect(() => {
    const controller = new AbortController();
    const options = { token: accessToken, signal: controller.signal };
    setLoading(true);
    setLoadError('');
    async function load() {
      try {
        if (section === 'orders') setOrders((await portalRequest<Order[] | null>(path, options)) ?? []);
        if (section === 'api-keys') setKeys((await portalRequest<ApiKey[] | null>(path, options)) ?? []);
        if (section === 'webhooks') {
          const [webhooks, events] = await Promise.all([
            portalRequest<Webhook[] | null>(path, options),
            portalRequest<EventType[] | null>('/merchants/webhook-event-types', options),
          ]);
          setHooks(webhooks ?? []);
          setCatalog(events ?? []);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setLoadError(errorMessage(cause));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [accessToken, path, revision, section]);

  async function mutate(action: () => Promise<void>) {
    if (mutationPending.current) return;
    mutationPending.current = true;
    setPending(true);
    setActionError('');
    setNotice('');
    try {
      await action();
      setRevision(current => current + 1);
    } catch (cause) {
      setActionError(errorMessage(cause));
    } finally {
      mutationPending.current = false;
      setPending(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await mutate(async () => {
      if (section === 'api-keys') {
        const scopes = data.getAll('scope');
        if (!scopes.length) throw new PortalError('Select at least one permission.', 400);
        const result = await portalRequest<{ api_key?: string; plaintext_key?: string }>(path, {
          token: accessToken, method: 'POST', body: { label: data.get('label'), scopes },
        });
        const plaintext = result?.api_key || result?.plaintext_key;
        if (!plaintext) throw new PortalError('The server did not return the new key. Check the key list.', 200);
        setSecret(plaintext);
      } else {
        const events = data.getAll('event');
        if (!events.length) throw new PortalError('Select at least one event.', 400);
        const url = String(data.get('url'));
        const allowHttpDev = import.meta.env.DEV || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        if (!url.startsWith('https://') && !(allowHttpDev && (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')))) {
          throw new PortalError('Enter an HTTPS endpoint.', 400);
        }
        const result = await portalRequest<{ signing_secret: string }>(path, {
          token: accessToken, method: 'POST', body: { url, events },
        });
        if (!result?.signing_secret) throw new PortalError('The server did not return a signing secret. Check the webhook list.', 200);
        setSecret(result.signing_secret);
      }
      form.reset();
    });
  }

  const statuses = [...new Set(orders.map(order => order.status))];
  const filtered = orders.filter(order => (!status || status === order.status) &&
    `${order.tracking_number} ${order.merchant_reference ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pageCount = Math.max(1, Math.ceil(filtered.length / ordersPerPage));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * ordersPerPage;
  const visibleOrders = filtered.slice(start, start + ordersPerPage);

  return (
    <PortalLayout title={titles[section]} profile="merchant">
      {section === 'orders' && accessToken && <MerchantProfileBanner key={accessToken} token={accessToken} />}

      {loadError && (
        <Card className="mb-6 border-status-error-border bg-status-error-bg">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div role="alert" className="flex items-center gap-2 text-sm text-status-error-ink">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              data-testid="merchant-retry-btn"
              onClick={() => setRevision(current => current + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {loading && (
        <Card role="status" aria-label={`Loading ${titles[section].toLowerCase()}`}>
          <CardHeader className="space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </CardContent>
        </Card>
      )}

      {!loading && !loadError && section === 'orders' && (
        <Card className="border-border bg-surface">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5 text-primary" aria-hidden="true" />
                <CardTitle className="text-lg">Orders</CardTitle>
              </div>
              <CardDescription className="tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'order' : 'orders'} in view
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="merchant-order-search">Search orders</Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-muted" aria-hidden="true" />
                  <Input
                    id="merchant-order-search"
                    type="search"
                    placeholder="Tracking ID or merchant reference…"
                    className="pl-9"
                    value={search}
                    onChange={event => { setSearch(event.target.value); setPage(1); }}
                    data-testid="merchant-order-search"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="merchant-order-filter">Status</Label>
                <NativeSelect
                  id="merchant-order-filter"
                  value={status}
                  onChange={event => { setStatus(event.target.value); setPage(1); }}
                  data-testid="merchant-order-filter"
                >
                  <option value="">All statuses</option>
                  {statuses.map(item => (
                    <option key={item} value={item}>
                      {statusLabel(item)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            {filtered.length ? (
              <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="Orders table">
                <Table aria-label="Merchant orders" data-testid="merchant-order-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tracking number</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleOrders.map(order => (
                      <TableRow key={order.parcel_id}>
                        <TableCell className="font-mono text-xs font-medium tabular-nums">
                          <Link
                            to={`/portal/tracking/${encodeURIComponent(order.tracking_number)}`}
                            className="text-primary hover:underline"
                          >
                            {order.tracking_number}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <PortalStatus status={order.status} />
                        </TableCell>
                        <TableCell className="text-sm text-text">
                          {[order.recipient_name, order.dropoff_city].filter(Boolean).join(' · ') || '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                          {order.merchant_reference || '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums text-text-muted">
                          {new Date(order.created_at).toLocaleDateString('en-LK')}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`View details for ${order.tracking_number}`}
                            data-testid={`merchant-order-details-btn-${order.parcel_id}`}
                            onClick={() => setSelectedOrder({ parcel_id: order.parcel_id, tracking_number: order.tracking_number })}
                          >
                            Details
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-border bg-surface-subtle px-6 py-10 text-center">
                <EmptyStateVector variant={orders.length ? 'no-route-match' : 'no-parcels'} />
                <div className="space-y-1">
                  <p role="status" className="text-sm font-medium text-text" data-testid="merchant-order-empty">
                    {orders.length ? 'No orders match your filters.' : 'No orders yet.'}
                  </p>
                  <p className="text-xs text-text-muted">
                    {orders.length
                      ? 'Try clearing your search query or selecting all statuses.'
                      : 'Import a CSV batch below or create orders via the Merchant API.'}
                  </p>
                </div>
                {orders.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="merchant-order-reset-btn"
                    onClick={() => { setSearch(''); setStatus(''); setPage(1); }}
                  >
                    Reset filters
                  </Button>
                )}
              </div>
            )}

            {pageCount > 1 && (
              <nav className="flex items-center justify-between border-t border-border pt-4" aria-label="Order pages">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                <span role="status" className="font-mono text-xs tabular-nums text-text-muted">
                  Page {currentPage} of {pageCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage === pageCount}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </nav>
            )}
          </CardContent>
        </Card>
      )}

      {section === 'orders' && (
        <MerchantOrderImport token={accessToken} onComplete={() => setRevision(current => current + 1)} />
      )}

      {!loading && !loadError && section !== 'orders' && (
        <div className="space-y-6">
          <Card className="border-border bg-surface">
            <CardHeader>
              <div className="flex items-center gap-2">
                {section === 'api-keys' ? (
                  <Key className="h-5 w-5 text-primary" aria-hidden="true" />
                ) : (
                  <WebhookIcon className="h-5 w-5 text-primary" aria-hidden="true" />
                )}
                <CardTitle className="text-lg">
                  {section === 'api-keys' ? 'Create an API key' : 'Add a webhook'}
                </CardTitle>
              </div>
              <CardDescription>
                {section === 'api-keys'
                  ? 'Generate scoped credentials for server-to-server B2B parcel booking.'
                  : 'Subscribe an HTTPS endpoint to real-time HMAC-SHA256 signed parcel lifecycle events.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={create} className="space-y-4">
                <fieldset disabled={pending || Boolean(secret)} className="space-y-4">
                  {section === 'api-keys' ? (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="merchant-key-label-input">Key label</Label>
                        <Input
                          id="merchant-key-label-input"
                          name="label"
                          required
                          maxLength={100}
                          placeholder="e.g. Production Shopify Connector"
                          data-testid="merchant-key-label-input"
                        />
                      </div>
                      <div className="space-y-2">
                        <span className="text-sm font-medium text-text">Permissions</span>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="flex cursor-pointer items-center gap-2.5 rounded-sm border border-border bg-surface-subtle px-3 py-2.5 text-sm text-text">
                            <Input
                              className="!h-4 !w-4 shrink-0"
                              type="checkbox"
                              name="scope"
                              value="parcels:read"
                              data-testid="merchant-key-read-scope"
                            />
                            <span>Read parcels</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-2.5 rounded-sm border border-border bg-surface-subtle px-3 py-2.5 text-sm text-text">
                            <Input
                              className="!h-4 !w-4 shrink-0"
                              type="checkbox"
                              name="scope"
                              value="parcels:create"
                              data-testid="merchant-key-create-scope"
                            />
                            <span>Create parcels</span>
                          </label>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="merchant-webhook-url-input">Endpoint URL</Label>
                        <Input
                          id="merchant-webhook-url-input"
                          name="url"
                          type="url"
                          required
                          placeholder="https://api.yourstore.com/webhooks/swiftdrop"
                          className="font-mono text-sm"
                          data-testid="merchant-webhook-url-input"
                        />
                      </div>
                      <div className="space-y-2">
                        <span className="text-sm font-medium text-text">Subscribed events</span>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {catalog.map(event => (
                            <label
                              key={event.event_type}
                              className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-border bg-surface-subtle px-3 py-2.5 text-sm text-text"
                            >
                              <Input
                                className="mt-0.5 !h-4 !w-4 shrink-0"
                                type="checkbox"
                                name="event"
                                value={event.event_type}
                                data-testid={`merchant-webhook-event-${event.event_type}`}
                              />
                              <span className="space-y-0.5">
                                <span className="block font-medium text-text">{event.description || event.event_type}</span>
                                <span className="block font-mono text-xs text-text-muted">{event.event_type}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                  <div className="flex items-center gap-2">
                    <Button data-testid="merchant-credential-create-btn">
                      {section === 'api-keys'
                        ? (pending && !remove ? 'Creating key…' : 'Create key')
                        : (pending && !remove ? 'Adding webhook…' : 'Add webhook')}
                    </Button>
                  </div>
                </fieldset>
              </form>
              {!remove && <PortalErrorMessage message={actionError} />}
              {notice && (
                <p role="status" className="text-sm font-medium text-status-success-ink">
                  {notice}
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="border-border bg-surface">
            <CardHeader>
              <CardTitle className="text-lg">{titles[section]}</CardTitle>
              <CardDescription>
                {section === 'api-keys'
                  ? 'Active and revoked API credentials for your merchant tenant.'
                  : 'Configured webhook endpoints and recent delivery inspection.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {section === 'api-keys' ? (
                keys.length ? (
                  keys.map(key => (
                    <div
                      key={key.key_id}
                      className="flex flex-col gap-3 rounded-md border border-border bg-surface-subtle p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-text">{key.label}</span>
                          <code className="rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-xs tabular-nums text-text">
                            {key.key_prefix}
                          </code>
                          <PortalStatus status={key.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                          {!!key.scopes?.length && (
                            <div className="flex flex-wrap gap-1">
                              {key.scopes.map(scope => (
                                <Badge key={scope} variant="outline" className="font-mono text-xs normal-case tracking-normal">
                                  {scope}
                                </Badge>
                              ))}
                            </div>
                          )}
                          {key.created_at && (
                            <span className="font-mono tabular-nums">
                              Created <time dateTime={key.created_at}>{new Date(key.created_at).toLocaleDateString('en-LK')}</time>
                            </span>
                          )}
                        </div>
                      </div>
                      {key.status === 'ACTIVE' && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={pending}
                          data-testid="merchant-key-revoke-btn"
                          onClick={() => setRemove({ id: key.key_id, label: key.label })}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-border bg-surface-subtle px-6 py-8 text-center">
                    <EmptyStateVector variant="no-route-match" />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-text">No API keys yet.</p>
                      <p className="text-xs text-text-muted">Create your first API key above to authenticate B2B requests.</p>
                    </div>
                  </div>
                )
              ) : hooks.length ? (
                hooks.map(hook => (
                  <WebhookCardRow
                    key={hook.webhook_id}
                    hook={hook}
                    pending={pending}
                    onRemove={() => setRemove({ id: hook.webhook_id, label: hook.url })}
                  />
                ))
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 rounded-md border border-border bg-surface-subtle px-6 py-8 text-center">
                  <EmptyStateVector variant="no-webhooks" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-text">No webhooks yet.</p>
                    <p className="text-xs text-text-muted">
                      Add an HTTPS endpoint above to receive real-time parcel status callbacks.
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {selectedOrder && (
        <OrderDetailDialog
          parcelId={selectedOrder.parcel_id}
          trackingNumber={selectedOrder.tracking_number}
          token={accessToken}
          onClose={() => {
            setSelectedOrder(undefined);
            if (searchParams.has('order')) {
              const next = new URLSearchParams(searchParams);
              next.delete('order');
              setSearchParams(next, { replace: true });
            }
          }}
        />
      )}

      {secret && <OneTimeSecret secret={secret} close={() => setSecret('')} />}

      {remove && (
        <ConfirmRemovalDialog
          remove={remove}
          section={section}
          pending={pending}
          actionError={actionError}
          onConfirm={() => void mutate(async () => {
            await portalRequest(`${path}/${encodeURIComponent(remove.id)}`, { token: accessToken, method: 'DELETE' });
            setRemove(undefined);
            setNotice(section === 'api-keys' ? 'API key revoked.' : 'Webhook removed.');
          })}
          onClose={() => { setRemove(undefined); setActionError(''); }}
        />
      )}
    </PortalLayout>
  );
}

type ApplicationProfile = Profile & {
  address?: {
    line1: string;
    line2?: string;
    city: string;
    postal_code?: string;
    country: string;
  };
  created_at?: string;
};

const applicationBadgeVariant: Record<string, 'neutral' | 'success' | 'warning' | 'error'> = {
  PENDING: 'neutral',
  APPROVED: 'success',
  SUSPENDED: 'warning',
  REJECTED: 'error',
};

function formatApplicationAddress(address?: ApplicationProfile['address']) {
  if (!address) return '';
  return [address.line1, address.line2, address.city, address.postal_code, address.country]
    .filter(Boolean)
    .join(', ');
}

type ApplicationField =
  | 'business_name'
  | 'contact_email'
  | 'contact_phone'
  | 'line1'
  | 'line2'
  | 'city'
  | 'postal_code';

type ApplicationValues = Record<ApplicationField, string>;

const applicationFieldIds: Record<ApplicationField, string> = {
  business_name: 'merchant-business-name',
  contact_email: 'merchant-contact-email',
  contact_phone: 'merchant-contact-phone',
  line1: 'merchant-line1',
  line2: 'merchant-line2',
  city: 'merchant-city',
  postal_code: 'merchant-postal-code',
};

function normalizeSriLankanPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return '';
  if (/^0[1-9]\d{8}$/.test(cleaned)) return `+94${cleaned.slice(1)}`;
  if (/^94[1-9]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^[1-9]\d{8}$/.test(cleaned)) return `+94${cleaned}`;
  return cleaned;
}

function validateApplicationField(field: ApplicationField, rawValue: string): string {
  const value = rawValue.trim();
  switch (field) {
    case 'business_name':
      if (!value) return 'Enter your registered business name.';
      if (value.length < 2) return 'Business name must be at least 2 characters.';
      return '';
    case 'contact_email':
      if (!value) return 'Enter a contact email address.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        return 'Enter a valid email address, such as operations@company.lk.';
      }
      return '';
    case 'contact_phone': {
      if (!value) return 'Enter a contact phone number.';
      const normalized = normalizeSriLankanPhone(value);
      if (!/^\+94[1-9]\d{8}$/.test(normalized) && !/^\+[1-9]\d{7,14}$/.test(normalized)) {
        return 'Enter a valid Sri Lankan phone number (e.g. 077 123 4567 or +94771234567).';
      }
      return '';
    }
    case 'line1':
      if (!value) return 'Enter your street address for parcel pickup.';
      if (value.length < 3) return 'Include your building number and street name.';
      return '';
    case 'city':
      if (!value) return 'Enter the pickup city or town.';
      if (value.length < 2) return 'City name must be at least 2 characters.';
      return '';
    case 'postal_code':
      if (value && !/^\d{5}$/.test(value)) {
        return 'Sri Lankan postal codes are 5 digits (e.g. 00300).';
      }
      return '';
    default:
      return '';
  }
}

export function MerchantApplication() {
  const { accessToken, user } = useAuth();
  const [profile, setProfile] = useState<ApplicationProfile>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [values, setValues] = useState<ApplicationValues>(() => ({
    business_name: '',
    contact_email: user?.email ?? '',
    contact_phone: user?.phone ? normalizeSriLankanPhone(user.phone) : '',
    line1: '',
    line2: '',
    city: '',
    postal_code: '',
  }));
  const [touched, setTouched] = useState<Partial<Record<ApplicationField, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ApplicationField, string>>>({});
  const hasProfileRef = useRef(false);
  const errorAlertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setValues(current => ({
      ...current,
      contact_email: current.contact_email || user?.email || '',
      contact_phone: current.contact_phone || (user?.phone ? normalizeSriLankanPhone(user.phone) : ''),
    }));
  }, [user?.email, user?.phone]);

  function handleFieldChange(field: ApplicationField, nextValue: string) {
    setValues(current => ({ ...current, [field]: nextValue }));
    if (touched[field] || fieldErrors[field]) {
      setFieldErrors(current => ({ ...current, [field]: validateApplicationField(field, nextValue) }));
    }
  }

  function handleFieldBlur(field: ApplicationField) {
    let nextValue = values[field];
    if (field === 'contact_phone' && nextValue.trim()) {
      const normalized = normalizeSriLankanPhone(nextValue);
      if (/^\+[1-9]\d{7,14}$/.test(normalized)) {
        nextValue = normalized;
        setValues(current => ({ ...current, contact_phone: normalized }));
      }
    }
    setTouched(current => ({ ...current, [field]: true }));
    setFieldErrors(current => ({ ...current, [field]: validateApplicationField(field, nextValue) }));
  }

  useEffect(() => {
    const controller = new AbortController();
    const isInitial = !hasProfileRef.current;
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    setLookupFailed(false);
    setError('');
    void portalRequest<ApplicationProfile>('/merchants/me', { token: accessToken, signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          hasProfileRef.current = true;
          setProfile(result);
        }
      })
      .catch(cause => {
        if (!controller.signal.aborted && !(cause instanceof PortalError && cause.status === 404)) {
          setError(errorMessage(cause));
          if (isInitial) setLookupFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => controller.abort();
  }, [accessToken, retry]);

  useEffect(() => {
    if (error) errorAlertRef.current?.focus();
  }, [error]);

  const statusKey = profile?.status?.toUpperCase() ?? '';
  const formattedAddress = formatApplicationAddress(profile?.address);

  return (
    <PortalLayout
      title="Merchant application"
      subtitle="Apply for bulk CSV/JSON order imports, API keys, and real-time webhook notifications."
      profile="customer"
      applicationStatus={loading || lookupFailed ? undefined : profile?.status ?? null}
    >
      {loading ? (
        <Card role="status" aria-label="Checking application status">
          <CardHeader className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72" />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <Skeleton className="h-10 w-40" />
          </CardContent>
        </Card>
      ) : lookupFailed ? (
        <Card>
          <CardContent className="pt-6 space-y-4">
            <div
              ref={errorAlertRef}
              tabIndex={-1}
              role="alert"
              className="flex items-start gap-2.5 rounded-[8px] border border-status-error-border bg-status-error-bg px-3.5 py-3 text-sm text-status-error-ink focus:outline-none"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error || 'Unable to check your merchant application status.'}</span>
            </div>
            <Button variant="outline" onClick={() => setRetry(current => current + 1)}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry lookup
            </Button>
          </CardContent>
        </Card>
      ) : profile ? (
        <Card data-testid="merchant-application-status">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <CardTitle className="text-lg">{profile.business_name}</CardTitle>
              {profile.merchant_id && (
                <CardDescription className="font-mono text-xs tabular-nums">
                  Application ID: {profile.merchant_id}
                </CardDescription>
              )}
            </div>
            <Badge variant={applicationBadgeVariant[statusKey] ?? 'neutral'}>
              {statusLabel(profile.status)}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            {error && (
              <div
                ref={errorAlertRef}
                tabIndex={-1}
                role="alert"
                className="flex items-start gap-2.5 rounded-[8px] border border-status-error-border bg-status-error-bg px-3.5 py-3 text-sm text-status-error-ink focus:outline-none"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {(profile.contact_email || profile.contact_phone || formattedAddress || profile.created_at) && (
              <dl className="grid gap-3 rounded-[8px] border border-border bg-surface-subtle p-4 text-sm sm:grid-cols-2">
                {profile.contact_email && (
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Contact email</dt>
                    <dd className="mt-0.5 break-all text-text">{profile.contact_email}</dd>
                  </div>
                )}
                {profile.contact_phone && (
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Contact phone</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-text">{profile.contact_phone}</dd>
                  </div>
                )}
                {formattedAddress && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium text-text-muted">Pickup address</dt>
                    <dd className="mt-0.5 text-text">{formattedAddress}</dd>
                  </div>
                )}
                {profile.created_at && (
                  <div>
                    <dt className="text-xs font-medium text-text-muted">Submitted</dt>
                    <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                      {new Date(profile.created_at).toLocaleDateString('en-LK')}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {statusKey === 'PENDING' && (
              <div className="space-y-4">
                <p className="text-sm text-text-muted">
                  Your application is under review. Once approved, you can generate API keys, configure webhooks, and import orders.
                </p>
                <Button
                  variant="outline"
                  type="button"
                  disabled={refreshing}
                  onClick={() => setRetry(current => current + 1)}
                >
                  <RefreshCw className={refreshing ? 'mr-2 h-4 w-4 animate-spin' : 'mr-2 h-4 w-4'} aria-hidden="true" />
                  {refreshing ? 'Checking…' : 'Check status'}
                </Button>
              </div>
            )}

            {statusKey === 'APPROVED' && (
              <div className="space-y-4">
                <p className="text-sm text-text-muted">
                  Your merchant account is active and ready for B2B shipments.
                </p>
                <Button asChild>
                  <Link to="/merchant/dashboard">Open merchant dashboard</Link>
                </Button>
              </div>
            )}

            {statusKey === 'REJECTED' && (
              <div className="space-y-4">
                <p className="text-sm text-text-muted">
                  Your merchant application was not approved. Please contact SwiftDrop support if you need clarification or wish to appeal.
                </p>
                <Button asChild variant="outline">
                  <Link to="/dashboard">Back to dashboard</Link>
                </Button>
              </div>
            )}

            {statusKey === 'SUSPENDED' && (
              <div className="space-y-4">
                <p className="text-sm text-text-muted">
                  Your merchant account is currently suspended. Contact SwiftDrop support to resolve any outstanding issues.
                </p>
                <Button asChild variant="outline">
                  <Link to="/dashboard">Back to dashboard</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle className="text-lg">Apply for a merchant account</CardTitle>
            </div>
            <CardDescription>
              Submit your business and pickup address details to unlock B2B order imports, API keys, and webhooks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              onSubmit={async event => {
                event.preventDefault();
                if (pending) return;

                const normalizedPhone = normalizeSriLankanPhone(values.contact_phone);
                const nextValues: ApplicationValues = {
                  ...values,
                  contact_phone: normalizedPhone || values.contact_phone,
                };
                setValues(nextValues);

                const fields: ApplicationField[] = [
                  'business_name',
                  'contact_email',
                  'contact_phone',
                  'line1',
                  'line2',
                  'city',
                  'postal_code',
                ];
                const nextErrors: Partial<Record<ApplicationField, string>> = {};
                const nextTouched: Partial<Record<ApplicationField, boolean>> = {};
                let firstInvalid: ApplicationField | undefined;

                for (const field of fields) {
                  nextTouched[field] = true;
                  const message = validateApplicationField(field, nextValues[field]);
                  if (message) {
                    nextErrors[field] = message;
                    if (!firstInvalid) firstInvalid = field;
                  }
                }

                setTouched(nextTouched);
                setFieldErrors(nextErrors);

                if (firstInvalid) {
                  document.getElementById(applicationFieldIds[firstInvalid])?.focus();
                  return;
                }

                const line2 = nextValues.line2.trim();
                const postalCode = nextValues.postal_code.trim();
                setPending(true);
                setError('');
                try {
                  const created = await portalRequest<ApplicationProfile>('/merchants/applications', {
                    token: accessToken,
                    method: 'POST',
                    body: {
                      business_name: nextValues.business_name.trim(),
                      contact_email: nextValues.contact_email.trim(),
                      contact_phone: normalizedPhone,
                      address: {
                        line1: nextValues.line1.trim(),
                        ...(line2 ? { line2 } : {}),
                        city: nextValues.city.trim(),
                        ...(postalCode ? { postal_code: postalCode } : {}),
                        country: 'LK',
                      },
                    },
                  });
                  hasProfileRef.current = true;
                  setProfile(created);
                } catch (cause) {
                  if (cause instanceof PortalError && cause.status === 409) setRetry(current => current + 1);
                  else setError(errorMessage(cause));
                } finally {
                  setPending(false);
                }
              }}
              className="space-y-6"
            >
              {error && (
                <div
                  ref={errorAlertRef}
                  tabIndex={-1}
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[8px] border border-status-error-border bg-status-error-bg px-3.5 py-3 text-sm text-status-error-ink focus:outline-none"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <fieldset disabled={pending} className="space-y-6">
                <div className="space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-text">Business &amp; contact</h2>
                    <p className="text-xs text-text-muted">Primary business identity and operational contact details.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="merchant-business-name">Business name</Label>
                      <Input
                        id="merchant-business-name"
                        name="business_name"
                        type="text"
                        required
                        maxLength={200}
                        autoComplete="organization"
                        placeholder="Apex Electronics Pvt Ltd"
                        value={values.business_name}
                        onChange={e => handleFieldChange('business_name', e.target.value)}
                        onBlur={() => handleFieldBlur('business_name')}
                        aria-invalid={Boolean(fieldErrors.business_name)}
                        aria-describedby={fieldErrors.business_name ? 'merchant-business-name-error' : undefined}
                        className={fieldErrors.business_name ? 'border-status-error-border' : undefined}
                        data-testid="merchant-application-business_name-input"
                      />
                      {fieldErrors.business_name && (
                        <p id="merchant-business-name-error" role="alert" className="text-xs text-status-error-ink">
                          {fieldErrors.business_name}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="merchant-contact-email">Contact email</Label>
                      <Input
                        id="merchant-contact-email"
                        name="contact_email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="operations@company.lk"
                        value={values.contact_email}
                        onChange={e => handleFieldChange('contact_email', e.target.value)}
                        onBlur={() => handleFieldBlur('contact_email')}
                        aria-invalid={Boolean(fieldErrors.contact_email)}
                        aria-describedby={fieldErrors.contact_email ? 'merchant-contact-email-error' : undefined}
                        className={fieldErrors.contact_email ? 'border-status-error-border' : undefined}
                        data-testid="merchant-application-contact_email-input"
                      />
                      {fieldErrors.contact_email && (
                        <p id="merchant-contact-email-error" role="alert" className="text-xs text-status-error-ink">
                          {fieldErrors.contact_email}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="merchant-contact-phone">Contact phone</Label>
                      <Input
                        id="merchant-contact-phone"
                        name="contact_phone"
                        type="tel"
                        inputMode="tel"
                        required
                        autoComplete="tel"
                        placeholder="077 123 4567"
                        value={values.contact_phone}
                        onChange={e => handleFieldChange('contact_phone', e.target.value)}
                        onBlur={() => handleFieldBlur('contact_phone')}
                        aria-invalid={Boolean(fieldErrors.contact_phone)}
                        aria-describedby={fieldErrors.contact_phone ? 'merchant-contact-phone-error' : 'merchant-contact-phone-hint'}
                        className={fieldErrors.contact_phone ? 'border-status-error-border' : undefined}
                        data-testid="merchant-application-contact_phone-input"
                      />
                      {fieldErrors.contact_phone ? (
                        <p id="merchant-contact-phone-error" role="alert" className="text-xs text-status-error-ink">
                          {fieldErrors.contact_phone}
                        </p>
                      ) : (
                        <p id="merchant-contact-phone-hint" className="text-xs text-text-muted">
                          Local numbers (e.g. 077 123 4567) are automatically formatted to +94.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <Separator />

                <div className="space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-text">Pickup address</h2>
                    <p className="text-xs text-text-muted">Registered Sri Lankan dispatch and parcel collection location.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="merchant-line1">Street address</Label>
                      <Input
                        id="merchant-line1"
                        name="line1"
                        type="text"
                        required
                        autoComplete="street-address"
                        placeholder="45 Galle Road"
                        value={values.line1}
                        onChange={e => handleFieldChange('line1', e.target.value)}
                        onBlur={() => handleFieldBlur('line1')}
                        aria-invalid={Boolean(fieldErrors.line1)}
                        aria-describedby={fieldErrors.line1 ? 'merchant-line1-error' : undefined}
                        className={fieldErrors.line1 ? 'border-status-error-border' : undefined}
                        data-testid="merchant-application-line1-input"
                      />
                      {fieldErrors.line1 && (
                        <p id="merchant-line1-error" role="alert" className="text-xs text-status-error-ink">
                          {fieldErrors.line1}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="merchant-line2">Address line 2 (optional)</Label>
                      <Input
                        id="merchant-line2"
                        name="line2"
                        type="text"
                        autoComplete="address-line2"
                        placeholder="Suite, floor, or building"
                        value={values.line2}
                        onChange={e => handleFieldChange('line2', e.target.value)}
                        data-testid="merchant-application-line2-input"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="merchant-city">City</Label>
                      <Input
                        id="merchant-city"
                        name="city"
                        type="text"
                        required
                        autoComplete="address-level2"
                        placeholder="Colombo"
                        value={values.city}
                        onChange={e => handleFieldChange('city', e.target.value)}
                        onBlur={() => handleFieldBlur('city')}
                        aria-invalid={Boolean(fieldErrors.city)}
                        aria-describedby={fieldErrors.city ? 'merchant-city-error' : undefined}
                        className={fieldErrors.city ? 'border-status-error-border' : undefined}
                        data-testid="merchant-application-city-input"
                      />
                      {fieldErrors.city && (
                        <p id="merchant-city-error" role="alert" className="text-xs text-status-error-ink">
                          {fieldErrors.city}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="merchant-postal-code">Postal code (optional)</Label>
                      <Input
                        id="merchant-postal-code"
                        name="postal_code"
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        autoComplete="postal-code"
                        placeholder="00300"
                        value={values.postal_code}
                        onChange={e => handleFieldChange('postal_code', e.target.value)}
                        onBlur={() => handleFieldBlur('postal_code')}
                        aria-invalid={Boolean(fieldErrors.postal_code)}
                        aria-describedby={fieldErrors.postal_code ? 'merchant-postal-code-error' : undefined}
                        className={fieldErrors.postal_code ? 'font-mono tabular-nums border-status-error-border' : 'font-mono tabular-nums'}
                        data-testid="merchant-application-postal_code-input"
                      />
                      {fieldErrors.postal_code && (
                        <p id="merchant-postal-code-error" role="alert" className="text-xs text-status-error-ink">
                          {fieldErrors.postal_code}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </fieldset>

              <div className="flex items-center justify-end border-t border-border pt-4">
                <Button type="submit" disabled={pending} data-testid="merchant-application-submit-btn">
                  {pending ? 'Submitting application…' : 'Submit application'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </PortalLayout>
  );
}
