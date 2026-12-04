import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Webhook as WebhookIcon,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Checkbox } from '@/shared/components/ui/checkbox';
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
import { Skeleton } from '@/shared/components/ui/skeleton';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { errorMessage } from '@/features/customer-merchant/portal/api';
import { PortalErrorMessage } from '@/features/customer-merchant/portal/PortalLayout';
import {
  type MerchantWebhook,
  useCreateWebhook,
  useDeleteWebhook,
  useMerchantWebhooks,
  useWebhookEventTypes,
} from './merchantApi';
import { MerchantDevelopersLayout } from './MerchantDevelopersLayout';

function WebhookRow({
  hook,
  pending,
  onRemove,
}: {
  hook: MerchantWebhook;
  pending: boolean;
  onRemove: () => void;
}) {
  const [showSecretInfo, setShowSecretInfo] = useState(false);
  const [showSample, setShowSample] = useState(false);

  const sampleEvent = hook.events[0] ?? 'parcel.delivered.v1';
  const samplePayload = JSON.stringify(
    {
      event_id: 'evt_example_01',
      event_type: sampleEvent,
      webhook_id: hook.webhook_id,
      tracking_number: 'SD-20261204-SAMPLE',
      status: 'DELIVERED',
    },
    null,
    2,
  );

  return (
    <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all font-mono text-sm font-medium text-text">{hook.url}</code>
            <Badge variant={hook.enabled ? 'success' : 'neutral'}>
              {hook.enabled ? 'Active' : 'Paused'}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {hook.events.map((ev) => (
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
            onClick={() => setShowSecretInfo((v) => !v)}
          >
            {showSecretInfo ? (
              <EyeOff className="size-3.5" strokeWidth={1.5} />
            ) : (
              <Eye className="size-3.5" strokeWidth={1.5} />
            )}
            <span>{showSecretInfo ? 'Hide secret' : 'Signing secret'}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowSample((v) => !v)}
          >
            {showSample ? (
              <ChevronDown className="size-3.5" strokeWidth={1.5} />
            ) : (
              <ChevronRight className="size-3.5" strokeWidth={1.5} />
            )}
            <span>Sample payload</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            data-testid="merchant-webhook-delete-btn"
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" strokeWidth={1.5} />
            Remove
          </Button>
        </div>
      </div>

      {showSecretInfo && (
        <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs space-y-0.5">
          <p className="font-medium text-text">HMAC-SHA256 signing secret</p>
          <p className="font-mono tabular-nums text-text-muted">
            {hook.secret_last4
              ? `whsec_••••••••••••••••${hook.secret_last4}`
              : 'whsec_••••••••••••••••'}
          </p>
          <p className="text-text-subtle">
            Shown once when created. Verify incoming requests using the X-SwiftDrop-Signature header
          </p>
        </div>
      )}

      {showSample && (
        <div className="space-y-2 rounded-lg border border-border bg-surface p-3 text-xs">
          <p className="font-medium text-text-muted">Example payload shape for {sampleEvent}</p>
          <pre className="overflow-x-auto rounded-lg border border-chrome-line bg-chrome p-3 font-mono text-xs tabular-nums text-chrome-foreground">
            <code>{samplePayload}</code>
          </pre>
        </div>
      )}
    </div>
  );
}

function OneTimeSecretDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
  const [acknowledged, setAcknowledged] = useState(false);
  const [copied, setCopied] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && acknowledged) onClose(); }}>
      <DialogContent
        showClose={acknowledged}
        className="max-w-lg space-y-4 p-6"
        onEscapeKeyDown={(e) => { if (!acknowledged) e.preventDefault(); }}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-status-warning-border bg-status-warning-bg text-status-warning-ink">
            <ShieldAlert className="size-5" strokeWidth={1.5} />
          </div>
          <div className="space-y-1">
            <DialogTitle>Save your signing secret</DialogTitle>
            <DialogDescription>
              Copy this secret now. For security, it will never be displayed again
            </DialogDescription>
          </div>
        </div>

        <div className="rounded-lg border border-chrome-line bg-chrome p-3.5 text-chrome-foreground">
          <code className="block select-all break-all font-mono text-xs leading-relaxed tabular-nums">
            {secret}
          </code>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-subtle p-3 text-sm text-text">
          <Checkbox
            checked={acknowledged}
            onCheckedChange={(v) => setAcknowledged(Boolean(v))}
            data-testid="dismiss-key-modal-checkbox"
          />
          <span>I have safely copied and stored this signing secret</span>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            data-testid="one-time-key-copy-btn"
            onClick={() => {
              void navigator.clipboard.writeText(secret).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              });
            }}
          >
            {copied ? <Check className="size-4" strokeWidth={1.5} /> : <Copy className="size-4" strokeWidth={1.5} />}
            <span>{copied ? 'Copied' : 'Copy secret'}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!acknowledged}
            onClick={onClose}
            data-testid="merchant-secret-close-btn"
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function WebhooksPage() {
  const { accessToken } = useAuth();
  const hooksQuery = useMerchantWebhooks(accessToken);
  const catalogQuery = useWebhookEventTypes(accessToken);
  const createWebhook = useCreateWebhook(accessToken);
  const deleteWebhook = useDeleteWebhook(accessToken);

  const [createOpen, setCreateOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [secret, setSecret] = useState('');
  const [removeTarget, setRemoveTarget] = useState<{ id: string; label: string } | null>(null);
  const [removeError, setRemoveError] = useState('');

  const hooks = hooksQuery.data ?? [];
  const catalog = catalogQuery.data ?? [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (selectedEvents.length === 0) {
      setFormError('Select at least one event');
      return;
    }
    const cleanUrl = url.trim();
    const allowHttpDev =
      import.meta.env.DEV ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (
      !cleanUrl.startsWith('https://') &&
      !(allowHttpDev && (cleanUrl.startsWith('http://localhost') || cleanUrl.startsWith('http://127.0.0.1')))
    ) {
      setFormError('Enter a valid HTTPS URL');
      return;
    }

    try {
      const res = await createWebhook.mutateAsync({ url: cleanUrl, events: selectedEvents });
      if (!res?.signing_secret) {
        setFormError('Server did not return a signing secret. Check your webhook list');
        return;
      }
      setCreateOpen(false);
      setUrl('');
      setSelectedEvents([]);
      setSecret(res.signing_secret);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  return (
    <MerchantDevelopersLayout
      title="Webhooks"
      subtitle="Get instant HTTP updates on your server whenever a parcel status changes"
    >
      {hooksQuery.isError && (
        <Card className="mb-6 border-status-error-border bg-status-error-bg">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div role="alert" className="flex items-center gap-2 text-sm text-status-error-ink">
              <AlertCircle className="size-4 shrink-0" strokeWidth={1.5} />
              <span>{errorMessage(hooksQuery.error)}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void hooksQuery.refetch()}>
              <RefreshCw className="size-3.5" strokeWidth={1.5} />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {hooksQuery.isLoading ? (
        <Card>
          <CardContent className="p-6 space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-xl border-border bg-surface">
          <CardHeader className="flex flex-col gap-3 border-b border-border-subtle sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <WebhookIcon className="size-5 text-primary" strokeWidth={1.5} />
                <CardTitle className="text-lg">Webhook endpoints</CardTitle>
                <Badge variant="neutral" className="font-mono text-xs tabular-nums">
                  {hooks.length} / 10 active
                </Badge>
              </div>
              <CardDescription>
                Signed with HMAC-SHA256 so your server can verify every event came from SwiftDrop
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={hooks.length >= 10}
              onClick={() => {
                setFormError('');
                setCreateOpen(true);
              }}
              className="gap-1.5 rounded-full px-4 tp-press"
              data-testid="merchant-open-create-webhook-btn"
            >
              <Plus className="size-4" strokeWidth={1.5} />
              Add webhook
            </Button>
          </CardHeader>

          <CardContent className="space-y-3 pt-5">
            {hooks.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface-subtle px-6 py-10 text-center">
                <EmptyStateVector variant="no-webhooks" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-text">No webhooks yet</p>
                  <p className="text-xs text-text-muted">
                    Add an HTTPS endpoint to receive automatic delivery status updates
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="rounded-full px-4"
                  onClick={() => setCreateOpen(true)}
                >
                  Add your first webhook
                </Button>
              </div>
            ) : (
              hooks.map((hook) => (
                <WebhookRow
                  key={hook.webhook_id}
                  hook={hook}
                  pending={deleteWebhook.isPending}
                  onRemove={() => {
                    setRemoveError('');
                    setRemoveTarget({ id: hook.webhook_id, label: hook.url });
                  }}
                />
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Add Webhook Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add webhook endpoint</DialogTitle>
            <DialogDescription>
              The public HTTPS URL where SwiftDrop will send parcel updates
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="merchant-webhook-url-input">Endpoint URL</Label>
              <Input
                id="merchant-webhook-url-input"
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.yourstore.com/webhooks/swiftdrop"
                className="font-mono text-sm"
                data-testid="merchant-webhook-url-input"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-text">Events to send</span>
                {catalog.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      setSelectedEvents(
                        selectedEvents.length === catalog.length
                          ? []
                          : catalog.map((c) => c.event_type),
                      )
                    }
                  >
                    {selectedEvents.length === catalog.length ? 'Clear all' : 'Select all'}
                  </Button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {catalog.map((event) => {
                  const checked = selectedEvents.includes(event.event_type);
                  return (
                    <label
                      key={event.event_type}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-subtle px-3 py-2.5 text-sm text-text"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) =>
                          setSelectedEvents((prev) =>
                            v
                              ? [...prev, event.event_type]
                              : prev.filter((x) => x !== event.event_type),
                          )
                        }
                        data-testid={`merchant-webhook-event-${event.event_type}`}
                      />
                      <span className="space-y-0.5">
                        <span className="block text-xs font-medium text-text">
                          {event.description || event.event_type}
                        </span>
                        <span className="block font-mono text-xs text-text-muted">
                          {event.event_type}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <PortalErrorMessage message={formError} />

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createWebhook.isPending} data-testid="merchant-credential-create-btn">
                {createWebhook.isPending ? 'Adding' : 'Add webhook'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {secret && <OneTimeSecretDialog secret={secret} onClose={() => setSecret('')} />}

      {removeTarget && (
        <Dialog open onOpenChange={(open) => { if (!open && !deleteWebhook.isPending) setRemoveTarget(null); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="size-5 text-status-error-ink" strokeWidth={1.5} />
                Remove webhook
              </DialogTitle>
              <DialogDescription className="break-all">
                <strong className="text-text">{removeTarget.label}</strong> will stop receiving parcel updates
              </DialogDescription>
            </DialogHeader>
            <PortalErrorMessage message={removeError} />
            <DialogFooter className="gap-2">
              <Button variant="outline" disabled={deleteWebhook.isPending} onClick={() => setRemoveTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={deleteWebhook.isPending}
                data-testid="merchant-credential-confirm-btn"
                onClick={() => {
                  void deleteWebhook
                    .mutateAsync(removeTarget.id)
                    .then(() => setRemoveTarget(null))
                    .catch((err) => setRemoveError(errorMessage(err)));
                }}
              >
                {deleteWebhook.isPending ? 'Removing' : 'Remove webhook'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </MerchantDevelopersLayout>
  );
}
