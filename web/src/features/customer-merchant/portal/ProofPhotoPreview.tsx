import { useEffect, useState } from 'react';
import { AlertCircle, Download } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { apiBase } from './api';

function resolveProofUrl(proofUrl: string): string {
  if (proofUrl.startsWith('/api/v1/')) {
    return `${apiBase}${proofUrl.slice('/api/v1'.length)}`;
  }
  return proofUrl;
}

export function ProofPhotoPreview({
  proofUrl,
  proofType,
  trackingNumber,
  token,
}: {
  proofUrl: string;
  proofType?: string;
  trackingNumber: string;
  token: string | null;
}) {
  const isSignature = proofType?.toUpperCase() === 'SIGNATURE';
  const [objectUrl, setObjectUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl = '';
    setLoading(true);
    setError('');
    setObjectUrl('');

    void fetch(resolveProofUrl(proofUrl), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) {
          throw new Error('Could not load proof-of-delivery photo.');
        }
        return response.blob();
      })
      .then(blob => {
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(cause => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Could not load proof-of-delivery photo.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [proofUrl, token]);

  if (loading) {
    return <Skeleton className="h-44 w-full" role="status" aria-label="Loading proof photo" />;
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex items-start gap-2 rounded-sm border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-ink"
      >
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{error}</span>
      </div>
    );
  }

  if (!objectUrl) return null;

  return (
    <div className="space-y-2 tp-fade-up">
      <div
        className={
          isSignature
            ? 'overflow-hidden rounded-md border border-border bg-white p-2'
            : 'overflow-hidden rounded-md border border-border bg-surface'
        }
      >
        <img
          src={objectUrl}
          alt={isSignature ? `Signature proof of delivery for ${trackingNumber}` : `Proof of delivery for ${trackingNumber}`}
          className="max-h-52 w-full object-contain"
        />
      </div>
      <div className="flex justify-end">
        <Button asChild variant="outline" size="sm" className="tp-press">
          <a
            href={objectUrl}
            download={isSignature ? `swiftdrop-signature-${trackingNumber}.svg` : `swiftdrop-proof-${trackingNumber}.jpg`}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {isSignature ? 'Download signature' : 'Download photo'}
          </a>
        </Button>
      </div>
    </div>
  );
}
