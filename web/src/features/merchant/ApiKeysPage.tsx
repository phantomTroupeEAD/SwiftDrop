import { useState, type FormEvent } from 'react';
import { AlertCircle, AlertTriangle, Check, Copy, Key, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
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
import { NativeSelect } from '@/shared/components/ui/native-select';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { errorMessage, statusLabel } from '@/features/customer-merchant/portal/api';
import { PortalErrorMessage, PortalStatus } from '@/features/customer-merchant/portal/PortalLayout';
import {
  useCreateApiKey,
  useMerchantApiKeys,
  useRevokeApiKey,
} from './merchantApi';
import { MerchantDevelopersLayout } from './MerchantDevelopersLayout';

function OneTimeKeyDialog({ secret, onClose }: { secret: string; onClose: () => void }) {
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
            <ShieldAlert className="size-5" strokeWidth={1.5} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <DialogTitle>Save your API key now</DialogTitle>
            <DialogDescription>
              Copy this key now. For security, it will never be shown again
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
          <span>I have safely copied and stored this key</span>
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
            <span>{copied ? 'Copied' : 'Copy key'}</span>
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

export function ApiKeysPage() {
  const { accessToken } = useAuth();
  const keysQuery = useMerchantApiKeys(accessToken);
  const createKey = useCreateApiKey(accessToken);
  const revokeKey = useRevokeApiKey(accessToken);

  const [createOpen, setCreateOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [readScope, setReadScope] = useState(true);
  const [createScope, setCreateScope] = useState(true);
  const [expiryDays, setExpiryDays] = useState('never');
  const [formError, setFormError] = useState('');
  const [secret, setSecret] = useState('');
  const [removeTarget, setRemoveTarget] = useState<{ id: string; label: string } | null>(null);
  const [revokeError, setRevokeError] = useState('');
  const [copiedPrefix, setCopiedPrefix] = useState<string | null>(null);

  const keys = keysQuery.data ?? [];
  const activeCount = keys.filter((k) => k.status === 'ACTIVE').length;

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const scopes: string[] = [];
    if (readScope) scopes.push('parcels:read');
    if (createScope) scopes.push('parcels:create');
    if (scopes.length === 0) {
      setFormError('Select at least one permission');
      return;
    }

    let expires_at: string | undefined;
    if (expiryDays !== 'never') {
      const days = Number(expiryDays);
      expires_at = new Date(Date.now() + days * 86_400_000).toISOString();
    }

    try {
      const res = await createKey.mutateAsync({
        label: label.trim(),
        scopes,
        expires_at,
      });
      const plaintext = res?.api_key || res?.plaintext_key;
      if (!plaintext) {
        setFormError('Server did not return the new key. Refresh and check your key list');
        return;
      }
      setCreateOpen(false);
      setLabel('');
      setSecret(plaintext);
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  return (
    <MerchantDevelopersLayout
      title="API keys"
      subtitle="Connect your store or ERP to book orders and check statuses automatically"
    >
      {keysQuery.isError && (
        <Card className="mb-6 border-status-error-border bg-status-error-bg">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div role="alert" className="flex items-center gap-2 text-sm text-status-error-ink">
              <AlertCircle className="size-4 shrink-0" strokeWidth={1.5} />
              <span>{errorMessage(keysQuery.error)}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => void keysQuery.refetch()}>
              <RefreshCw className="size-3.5" strokeWidth={1.5} />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {keysQuery.isLoading ? (
        <Card>
          <CardContent className="p-6 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-xl border-border bg-surface">
          <CardHeader className="flex flex-col gap-3 border-b border-border-subtle sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Key className="size-5 text-primary" strokeWidth={1.5} />
                <CardTitle className="text-lg">Your API keys</CardTitle>
                <Badge variant="neutral" className="font-mono text-xs tabular-nums">
                  {activeCount} / 5 active
                </Badge>
              </div>
              <CardDescription>
                Keep keys secret on your server. Revoke immediately if exposed
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={activeCount >= 5}
              onClick={() => {
                setFormError('');
                setCreateOpen(true);
              }}
              className="gap-1.5 rounded-full px-4 tp-press"
              data-testid="merchant-open-create-key-btn"
            >
              <Plus className="size-4" strokeWidth={1.5} />
              Create API key
            </Button>
          </CardHeader>

          <CardContent className="space-y-3 pt-5">
            {keys.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface-subtle px-6 py-10 text-center">
                <EmptyStateVector variant="no-route-match" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-text">No API keys yet</p>
                  <p className="text-xs text-text-muted">
                    Create a key to connect your Shopify, WooCommerce, or custom store
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="rounded-full px-4"
                  onClick={() => setCreateOpen(true)}
                >
                  Create your first key
                </Button>
              </div>
            ) : (
              keys.map((key) => (
                <div
                  key={key.key_id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-surface-subtle p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text">{key.label}</span>
                      <div className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5">
                        <code className="font-mono text-xs tabular-nums text-text">{key.key_prefix}</code>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-5"
                          aria-label={`Copy prefix ${key.key_prefix}`}
                          onClick={() => {
                            void navigator.clipboard.writeText(key.key_prefix).then(() => {
                              setCopiedPrefix(key.key_id);
                              setTimeout(() => setCopiedPrefix(null), 1200);
                            });
                          }}
                        >
                          {copiedPrefix === key.key_id ? (
                            <Check className="size-3 text-status-success-ink" strokeWidth={1.5} />
                          ) : (
                            <Copy className="size-3" strokeWidth={1.5} />
                          )}
                        </Button>
                      </div>
                      <PortalStatus status={statusLabel(key.status)} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
                      {key.scopes && key.scopes.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {key.scopes.map((scope) => (
                            <Badge key={scope} variant="outline" className="font-mono text-xs normal-case tracking-normal">
                              {scope}
                            </Badge>
                          ))}
                        </div>
                      )}
                      {key.created_at && (
                        <span className="font-mono tabular-nums">
                          Created {new Date(key.created_at).toLocaleDateString('en-LK')}
                        </span>
                      )}
                      <span className="font-mono tabular-nums">
                        Last used:{' '}
                        {key.last_used_at
                          ? new Date(key.last_used_at).toLocaleDateString('en-LK')
                          : 'Never'}
                      </span>
                      {key.expires_at && (
                        <span className="font-mono tabular-nums">
                          Expires {new Date(key.expires_at).toLocaleDateString('en-LK')}
                        </span>
                      )}
                    </div>
                  </div>

                  {key.status === 'ACTIVE' && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revokeKey.isPending}
                      data-testid="merchant-key-revoke-btn"
                      onClick={() => {
                        setRevokeError('');
                        setRemoveTarget({ id: key.key_id, label: key.label });
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Create Key Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create API key</DialogTitle>
            <DialogDescription>
              Choose a name and permissions for this connection
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="merchant-key-label-input">Key name</Label>
              <Input
                id="merchant-key-label-input"
                required
                maxLength={100}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Shopify Store"
                data-testid="merchant-key-label-input"
              />
            </div>

            <div className="space-y-2">
              <span className="text-sm font-medium text-text">Permissions</span>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface-subtle px-3 py-2.5 text-sm text-text">
                  <Checkbox
                    checked={readScope}
                    onCheckedChange={(v) => setReadScope(Boolean(v))}
                    data-testid="merchant-key-read-scope"
                  />
                  <span>Read orders</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface-subtle px-3 py-2.5 text-sm text-text">
                  <Checkbox
                    checked={createScope}
                    onCheckedChange={(v) => setCreateScope(Boolean(v))}
                    data-testid="merchant-key-create-scope"
                  />
                  <span>Create orders</span>
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="merchant-key-expiry">Expiration</Label>
              <NativeSelect
                id="merchant-key-expiry"
                value={expiryDays}
                onChange={(e) => setExpiryDays(e.target.value)}
              >
                <option value="never">No expiration</option>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="365">1 year</option>
              </NativeSelect>
            </div>

            <PortalErrorMessage message={formError} />

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createKey.isPending} data-testid="merchant-credential-create-btn">
                {createKey.isPending ? 'Creating' : 'Create key'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {secret && <OneTimeKeyDialog secret={secret} onClose={() => setSecret('')} />}

      {removeTarget && (
        <Dialog open onOpenChange={(open) => { if (!open && !revokeKey.isPending) setRemoveTarget(null); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="size-5 text-status-error-ink" strokeWidth={1.5} />
                Revoke API key
              </DialogTitle>
              <DialogDescription>
                <strong className="text-text">{removeTarget.label}</strong> will stop working immediately
              </DialogDescription>
            </DialogHeader>
            <PortalErrorMessage message={revokeError} />
            <DialogFooter className="gap-2">
              <Button variant="outline" disabled={revokeKey.isPending} onClick={() => setRemoveTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={revokeKey.isPending}
                data-testid="merchant-credential-confirm-btn"
                onClick={() => {
                  void revokeKey
                    .mutateAsync(removeTarget.id)
                    .then(() => setRemoveTarget(null))
                    .catch((err) => setRevokeError(errorMessage(err)));
                }}
              >
                {revokeKey.isPending ? 'Revoking' : 'Revoke key'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </MerchantDevelopersLayout>
  );
}
