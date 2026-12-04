import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import { ArrowRight, History, Search, Store } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { extractTrackingNumber } from '@/features/customer-merchant/portal/api';
import type { OpsNavItem } from './opsNav';

interface OpsCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: OpsNavItem[];
}

export function OpsCommandPalette({ open, onOpenChange, items }: OpsCommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const extractedTracking = extractTrackingNumber(query);

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-lg" data-testid="ops-command-palette">
        <DialogTitle className="sr-only">Quick jump and parcel lookup</DialogTitle>
        <DialogDescription className="sr-only">
          Jump to an operations screen or look up a parcel tracking number
        </DialogDescription>
        <Command className="flex min-w-0 w-full flex-col bg-surface text-text">
          <div className="flex min-w-0 items-center gap-2.5 border-b border-border px-4 py-3 pr-12">
            <Search className="size-4 shrink-0 text-text-subtle" strokeWidth={1.5} aria-hidden="true" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Jump to screen or paste tracking number (SD-...)"
              className="tp-input-bare min-w-0 w-full bg-transparent text-sm text-text placeholder:text-text-subtle focus:outline-none"
            />
          </div>

          <Command.List className="max-h-80 w-full min-w-0 overflow-y-auto p-2">
            <Command.Empty className="py-8 text-center text-sm text-text-muted">
              No matching screen. Paste a tracking ID to look it up
            </Command.Empty>

            {extractedTracking && (
              <Command.Group heading="Parcel lookup" className="px-2 py-1.5 text-xs font-medium text-text-subtle">
                <Command.Item
                  value={`track ${extractedTracking} ${query}`}
                  onSelect={() => go(`/ops/tracking?tracking=${encodeURIComponent(extractedTracking)}`)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                >
                  <span className="font-mono text-xs font-semibold tabular-nums text-primary">
                    Look up {extractedTracking}
                  </span>
                  <ArrowRight className="size-3.5 text-text-muted" strokeWidth={1.5} />
                </Command.Item>
              </Command.Group>
            )}

            <Command.Group heading="Quick actions" className="px-2 py-1.5 text-xs font-medium text-text-subtle">
              {items.some((i) => i.id === 'merchants') && (
                <Command.Item
                  value="review pending merchants approval queue"
                  onSelect={() => go('/ops/merchants?status=PENDING')}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                >
                  <Store className="size-4 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-text">Review pending merchants</p>
                    <p className="truncate text-xs text-text-muted">Open merchant applications waiting for approval</p>
                  </div>
                </Command.Item>
              )}
              {items.some((i) => i.id === 'audit') && (
                <Command.Item
                  value="view audit log history"
                  onSelect={() => go('/ops/audit')}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                >
                  <History className="size-4 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-text">Inspect audit log</p>
                    <p className="truncate text-xs text-text-muted">Review recent configuration and status changes</p>
                  </div>
                </Command.Item>
              )}
            </Command.Group>

            <Command.Group heading="Operations" className="px-2 py-1.5 text-xs font-medium text-text-subtle">
              {items.map((item) => (
                <Command.Item
                  key={item.id}
                  value={`${item.label} ${item.title} ${item.description}`}
                  onSelect={() => go(item.path)}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                >
                  <item.icon className="size-4 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-text">{item.label}</p>
                    <p className="truncate text-xs text-text-muted">{item.description}</p>
                  </div>
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
