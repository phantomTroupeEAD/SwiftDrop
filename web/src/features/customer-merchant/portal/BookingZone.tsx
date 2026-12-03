import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Label } from '@/shared/components/ui/label';
import { NativeSelect } from '@/shared/components/ui/native-select';
import { errorMessage, PortalError, portalRequest } from './api';

type Zone = { id: string; name: string };

export function BookingZone({
  postal,
  selected,
  onSelect,
}: {
  postal: string;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [lookup, setLookup] = useState<{ postal: string; zone?: Zone; choices?: Zone[]; error?: string }>();

  useEffect(() => {
    if (!/^\d{5}$/.test(postal)) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function resolve() {
      try {
        const zone = await portalRequest<Zone>(`/zones?postal_code=${postal}`, { signal });
        if (!signal.aborted) setLookup({ postal, zone });
      } catch (cause) {
        if (signal.aborted) return;
        try {
          if (!(cause instanceof PortalError && cause.status === 404)) throw cause;
          const choices = await portalRequest<Zone[]>('/zones', { signal });
          if (!signal.aborted) setLookup({ postal, choices });
        } catch (failure) {
          if (!signal.aborted) setLookup({ postal, error: errorMessage(failure) });
        }
      }
    }
    void resolve();
    return () => controller.abort();
  }, [postal]);

  if (!/^\d{5}$/.test(postal)) return null;
  if (lookup?.postal !== postal) {
    return (
      <p className="mt-3 text-xs font-medium text-text-muted" role="status">
        Checking delivery zone…
      </p>
    );
  }
  if (lookup.zone) {
    return (
      <div className="mt-3 tp-fade-up">
        <Badge variant="success" showDot className="font-mono text-xs">
          <MapPin className="size-3" aria-hidden="true" />
          Delivery zone · {lookup.zone.name}
        </Badge>
      </div>
    );
  }
  if (lookup.error) {
    return (
      <p
        role="status"
        className="mt-3 rounded-sm border border-status-error-border bg-status-error-bg px-3 py-2 text-xs text-status-error-ink"
      >
        {lookup.error}
      </p>
    );
  }
  if (!lookup.choices?.length) {
    return (
      <p className="mt-3 text-xs text-text-muted" role="status">
        No delivery zones are available. Check the address or try again later.
      </p>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-sm border border-border bg-surface p-3.5 text-sm tp-fade-up">
      <Label className="text-sm font-medium text-text">Delivery zone</Label>
      <span className="text-xs text-text-muted">
        Postal code <span className="font-mono tabular-nums">{postal}</span> is not mapped to an active delivery zone yet — choose the nearest delivery zone below.
      </span>
      <NativeSelect required value={selected} onChange={event => onSelect(event.target.value)}>
        <option value="">Select delivery zone</option>
        {lookup.choices?.map(zone => (
          <option key={zone.id} value={zone.id}>
            {zone.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
