import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Building2, RefreshCw } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Separator } from '@/shared/components/ui/separator';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Table } from '@/shared/components/ui/table';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/shared/components/ui/dialog';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Button } from '@/shared/components/ui/button';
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
  const [copyMessage, setCopyMessage] = useState('');
  return <Dialog open onOpenChange={open => { if (!open && acknowledged) close(); }}>
    <DialogContent showClose={acknowledged} className="space-y-4 p-6"
      onEscapeKeyDown={event => { if (!acknowledged) event.preventDefault(); }}
      onInteractOutside={event => event.preventDefault()}>
    <DialogTitle>Save your credential now</DialogTitle>
    <DialogDescription>Copy this secret now. It will never be displayed again.</DialogDescription>
    <code className="select-all break-all">{secret}</code>
    <label className="flex items-center gap-2">
      <Input type="checkbox" className="!h-4 !w-4" checked={acknowledged}
        onChange={event => setAcknowledged(event.target.checked)} data-testid="dismiss-key-modal-checkbox" />
      I have safely copied and stored this secret in my secure vault.
    </label>
    <div className="m6-actions">
      <Button data-testid="one-time-key-copy-btn" onClick={async () => {
        try {
          await navigator.clipboard.writeText(secret);
          setCopyMessage('Copied.');
        } catch {
          setCopyMessage('Clipboard unavailable. Select and copy the credential manually.');
        }
      }}>Copy credential</Button>
      <Button variant="outline" disabled={!acknowledged} onClick={close} data-testid="merchant-secret-close-btn">Done</Button>
    </div>
    <p role="status">{copyMessage}</p>
  </DialogContent></Dialog>;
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
        className="space-y-4 p-6"
        aria-label="Confirm credential removal"
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}
        onInteractOutside={event => event.preventDefault()}
      >
        <DialogTitle>{section === 'api-keys' ? 'Revoke API key' : 'Remove webhook'}</DialogTitle>
        <DialogDescription className="text-text">
          <strong className="break-all font-semibold text-text">{remove.label}</strong>{' '}
          {section === 'api-keys' ? 'will no longer be able to authenticate requests.' : 'will stop receiving SwiftDrop events.'}
        </DialogDescription>
        <PortalErrorMessage message={actionError} />
        <div className="m6-actions">
          <Button
            variant="destructive"
            disabled={pending}
            data-testid="merchant-credential-confirm-btn"
            onClick={onConfirm}
          >
            {section === 'api-keys' ? (pending ? 'Revoking key…' : 'Revoke key') : (pending ? 'Removing webhook…' : 'Remove webhook')}
          </Button>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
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

  return <PortalLayout title={titles[section]} profile="merchant">
    {section === 'orders' && accessToken && <MerchantProfileBanner key={accessToken} token={accessToken} />}
    <PortalErrorMessage message={loadError} />
    {loadError && <Button variant="outline" data-testid="merchant-retry-btn" onClick={() => setRevision(current => current + 1)}>Retry</Button>}
    {loading && <p role="status">Loading {titles[section].toLowerCase()}…</p>}
    {!loading && !loadError && section === 'orders' && <>
      <section className="m6-card">
        <h2>Orders</h2>
        <div className="m6-grid">
          <label className="m6-field">Search orders
            <Input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} data-testid="merchant-order-search" />
          </label>
          <label className="m6-field">Status
            <NativeSelect value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} data-testid="merchant-order-filter">
              <option value="">All statuses</option>
              {statuses.map(item => <option key={item} value={item}>{statusLabel(item)}</option>)}
            </NativeSelect>
          </label>
        </div>
        {filtered.length ? <div className="m6-scroll" tabIndex={0} role="region" aria-label="Orders table">
          <Table className="m6-table" role="table" aria-label="Merchant orders" data-testid="merchant-order-table"><thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col">Tracking number</th><th role="columnheader" scope="col">Status</th>
            <th role="columnheader" scope="col">Recipient</th><th role="columnheader" scope="col">Reference</th><th role="columnheader" scope="col">Created</th>
            <th role="columnheader" scope="col">Actions</th>
          </tr></thead><tbody role="rowgroup">
            {visibleOrders.map(order => <tr key={order.parcel_id} role="row">
              <td role="cell" className="whitespace-nowrap">
                <Button asChild variant="link" className="h-auto p-0 font-mono whitespace-nowrap">
                  <Link to={`/portal/tracking/${encodeURIComponent(order.tracking_number)}`}>{order.tracking_number}</Link>
                </Button>
              </td>
              <td role="cell"><PortalStatus status={order.status} /></td>
              <td role="cell" className="m6-order-meta">
                <span aria-hidden="true">Recipient </span>
                {[order.recipient_name, order.dropoff_city].filter(Boolean).join(' · ') || '—'}
              </td>
              <td role="cell" className="m6-order-meta whitespace-nowrap"><span aria-hidden="true">Reference </span>{order.merchant_reference || '—'}</td>
              <td role="cell" className="m6-order-meta whitespace-nowrap"><span aria-hidden="true">Created </span>{new Date(order.created_at).toLocaleDateString('en-LK')}</td>
              <td role="cell" className="whitespace-nowrap">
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
              </td>
            </tr>)}
          </tbody></Table>
        </div> : <div className="m6-empty">
          <p role="status" data-testid="merchant-order-empty">{orders.length ? 'No orders match your filters.' : 'No orders yet.'}</p>
          {orders.length > 0 && <Button type="button" variant="outline" data-testid="merchant-order-reset-btn"
            onClick={() => { setSearch(''); setStatus(''); setPage(1); }}>Reset filters</Button>}
        </div>}
        {pageCount > 1 && <nav className="m6-actions" aria-label="Order pages">
          <Button type="button" variant="outline" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</Button>
          <span role="status">Page {currentPage} of {pageCount}</span>
          <Button type="button" variant="outline" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
        </nav>}
      </section>
    </>}
    {section === 'orders' && <MerchantOrderImport token={accessToken} onComplete={() => setRevision(current => current + 1)} />}
    {!loading && !loadError && section !== 'orders' && <>
      <section className="m6-card">
        <h2>{section === 'api-keys' ? 'Create an API key' : 'Add a webhook'}</h2>
        <form onSubmit={create}>
          <fieldset disabled={pending || Boolean(secret)}>
            {section === 'api-keys' ? <>
              <label className="m6-field">Key label<Input name="label" required maxLength={100} data-testid="merchant-key-label-input" /></label>
              <label className="m6-choice"><Input className="!h-4 !w-4" type="checkbox" name="scope" value="parcels:read" data-testid="merchant-key-read-scope" /> Read parcels</label>
              <label className="m6-choice"><Input className="!h-4 !w-4" type="checkbox" name="scope" value="parcels:create" data-testid="merchant-key-create-scope" /> Create parcels</label>
            </> : <>
              <label className="m6-field">Endpoint URL
                <Input name="url" type="url" required placeholder="https://" data-testid="merchant-webhook-url-input" />
              </label>
              {catalog.map(event => <label key={event.event_type} className="m6-choice">
                <Input className="!h-4 !w-4" type="checkbox" name="event" value={event.event_type} data-testid={`merchant-webhook-event-${event.event_type}`} /> {event.description || event.event_type}
              </label>)}
            </>}
            <div className="m6-actions"><Button data-testid="merchant-credential-create-btn">
              {section === 'api-keys' ? (pending && !remove ? 'Creating key…' : 'Create key') : (pending && !remove ? 'Adding webhook…' : 'Add webhook')}
            </Button></div>
          </fieldset>
        </form>
        {!remove && <PortalErrorMessage message={actionError} />}
        {notice && <p role="status">{notice}</p>}
      </section>
      <section className="m6-card">
        <h2>{titles[section]}</h2>
        {section === 'api-keys' ? keys.length ? keys.map(key => <div key={key.key_id} className="m6-item">
          <div>
            <p>{key.label} · <code>{key.key_prefix}</code> <PortalStatus status={key.status} /></p>
            {!!key.scopes?.length && <p className="m6-muted">{key.scopes.join(', ')}</p>}
            {key.created_at && <p className="m6-muted">Created <time dateTime={key.created_at}>{new Date(key.created_at).toLocaleDateString('en-LK')}</time></p>}
          </div>
          {key.status === 'ACTIVE' && <Button variant="outline" disabled={pending} data-testid="merchant-key-revoke-btn"
            onClick={() => setRemove({ id: key.key_id, label: key.label })}>Revoke</Button>}
        </div>) : <p>No API keys yet.</p> : hooks.length ? hooks.map(hook => <div key={hook.webhook_id} className="m6-item">
          <div><p>{hook.url} · {hook.enabled ? 'Enabled' : 'Disabled'}</p><p className="m6-muted">{hook.events.join(', ')}</p></div>
          <Button variant="outline" disabled={pending} data-testid="merchant-webhook-delete-btn"
            onClick={() => setRemove({ id: hook.webhook_id, label: hook.url })}>Remove</Button>
        </div>) : <p>No webhooks yet.</p>}
      </section>
    </>}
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
  </PortalLayout>;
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
