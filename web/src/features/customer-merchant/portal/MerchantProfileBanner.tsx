import { useEffect, useState } from 'react';
import { AlertCircle, Building2, Check, Copy, Mail, Phone, RefreshCw, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { errorMessage, portalRequest } from './api';

export type MerchantProfile = {
  merchant_id: string;
  business_name: string;
  status: string;
  contact_email?: string;
  contact_phone?: string;
};

export function MerchantProfileBanner({ token }: { token: string }) {
  const [result, setResult] = useState<{ profile: MerchantProfile } | { error: string }>();
  const [attempt, setAttempt] = useState(0);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void portalRequest<MerchantProfile>('/merchants/me', { token, signal: controller.signal })
      .then(profile => {
        if (!profile?.merchant_id || !profile.business_name || !profile.status) {
          throw new Error('Invalid merchant profile');
        }
        if (!controller.signal.aborted) setResult({ profile });
      })
      .catch(cause => {
        if (!controller.signal.aborted) setResult({ error: errorMessage(cause) });
      });
    return () => controller.abort();
  }, [token, attempt]);

  const copyTenantId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1200);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <Card className="mb-6 border-border bg-surface">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-border bg-primary-tint text-primary">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <CardTitle className="text-base font-semibold text-text">Merchant profile</CardTitle>
            <p className="text-xs text-text-muted">Tenant isolation and verified shipper identity</p>
          </div>
        </div>
        {result && 'profile' in result && (
          <Badge variant={result.profile.status === 'APPROVED' ? 'success' : 'secondary'}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {result.profile.status}
          </Badge>
        )}
      </CardHeader>
      <CardContent>
        {!result ? (
          <div className="grid gap-3 sm:grid-cols-3" role="status" aria-label="Loading merchant profile">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : 'error' in result ? (
          <div className="space-y-3">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm text-status-error-ink"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Couldn’t load merchant profile. {result.error}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="merchant-profile-retry-btn"
              onClick={() => {
                setResult(undefined);
                setAttempt(value => value + 1);
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry profile
            </Button>
          </div>
        ) : (
          <dl className="grid gap-3 rounded-sm border border-border bg-surface-subtle p-3.5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-medium text-text-muted">Business</dt>
              <dd className="mt-0.5 font-medium text-text">{result.profile.business_name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-text-muted">Merchant tenant ID</dt>
              <dd className="mt-0.5 flex items-center gap-1.5">
                <code className="truncate font-mono text-xs tabular-nums text-text">
                  {result.profile.merchant_id}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-xs"
                  aria-label="Copy merchant tenant ID"
                  onClick={() => void copyTenantId(result.profile.merchant_id)}
                >
                  {copiedId ? (
                    <Check className="h-3 w-3 text-status-success-ink" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                </Button>
              </dd>
            </div>
            {result.profile.contact_email && (
              <div>
                <dt className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                  <Mail className="h-3 w-3" aria-hidden="true" />
                  Email
                </dt>
                <dd className="mt-0.5 break-all text-text">{result.profile.contact_email}</dd>
              </div>
            )}
            {result.profile.contact_phone && (
              <div>
                <dt className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                  <Phone className="h-3 w-3" aria-hidden="true" />
                  Phone
                </dt>
                <dd className="mt-0.5 font-mono text-xs tabular-nums text-text">
                  {result.profile.contact_phone}
                </dd>
              </div>
            )}
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
