import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import { useQuery } from '@tanstack/react-query';
import { Bell, BookOpen, FileSpreadsheet, Key, MapPin, Package, Plus, Search, Store, Webhook } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { Badge } from '@/shared/components/ui/badge';
import { usePortalStore } from '@/shared/stores/portalStore';
import { portalRequest, statusLabel } from './api';

type CommandParcel = {
  id?: string;
  parcel_id?: string;
  tracking_number: string;
  merchant_reference?: string;
  status: string;
  recipient_name?: string;
  dropoff_city?: string;
  dropoff?: { city?: string };
  item_description?: string;
};

export function ParcelCommandPalette() {
  const { user, accessToken } = useAuth();
  const navigate = useNavigate();
  const open = usePortalStore((s) => s.commandPaletteOpen);
  const setOpen = usePortalStore((s) => s.setCommandPaletteOpen);
  const toggleOpen = usePortalStore((s) => s.toggleCommandPalette);

  const isPortalUser = user?.role === 'CUSTOMER' || user?.role === 'MERCHANT';
  const isMerchant = user?.role === 'MERCHANT';

  useEffect(() => {
    if (!isPortalUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleOpen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPortalUser, toggleOpen]);

  const { data: parcels = [] } = useQuery({
    queryKey: ['parcels', 'command-palette', user?.id, user?.role],
    enabled: Boolean(open && isPortalUser && accessToken),
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      if (isMerchant) {
        return portalRequest<CommandParcel[]>('/merchant/orders', { token: accessToken, signal });
      }
      const res = await portalRequest<{ items: CommandParcel[] } | CommandParcel[]>(
        '/parcels?page=1&page_size=100',
        { token: accessToken, signal, allowUnwrapped: true },
      );
      return Array.isArray(res) ? res : res?.items ?? [];
    },
  });

  if (!isPortalUser) return null;

  const goTo = (path: string, state?: Record<string, unknown>) => {
    setOpen(false);
    navigate(path, state ? { state } : undefined);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-lg" data-testid="command-palette-dialog">
        <DialogTitle className="sr-only">Quick search parcels and actions</DialogTitle>
        <DialogDescription className="sr-only">
          Search by tracking number, order reference, recipient, or jump to a page.
        </DialogDescription>
        <Command className="flex flex-col bg-surface text-text">
          <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
            <Search className="size-4 shrink-0 text-text-subtle" strokeWidth={1.5} aria-hidden="true" />
            <Command.Input
              autoFocus
              placeholder={
                isMerchant
                  ? 'Search tracking ID, order ref, recipient, city'
                  : 'Search tracking ID, recipient, city, or action'
              }
              className="tp-input-bare w-full bg-transparent text-sm text-text placeholder:text-text-subtle focus:outline-none"
            />
          </div>
          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="py-8 text-center text-sm text-text-muted">
              No matching parcels or actions found
            </Command.Empty>

            <Command.Group heading="Quick actions" className="px-2 py-1.5 text-xs font-medium text-text-subtle">
              {isMerchant ? (
                <>
                  <Command.Item
                    value="Create single order new shipment"
                    onSelect={() => goTo('/portal/merchants/new')}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                  >
                    <Plus className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>Create an order</span>
                  </Command.Item>
                  <Command.Item
                    value="Upload CSV bulk spreadsheet import"
                    onSelect={() => goTo('/portal/merchants/import')}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                  >
                    <FileSpreadsheet className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>Upload orders (CSV)</span>
                  </Command.Item>
                  <Command.Item
                    value="Orders list view all shipments"
                    onSelect={() => goTo('/portal/merchants/orders')}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                  >
                    <Package className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>All orders</span>
                  </Command.Item>
                  <Command.Item
                    value="API keys developers credentials"
                    onSelect={() => goTo('/portal/merchants/api-keys')}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                  >
                    <Key className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>API keys</span>
                  </Command.Item>
                  <Command.Item
                    value="Webhooks callbacks events"
                    onSelect={() => goTo('/portal/merchants/webhooks')}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                  >
                    <Webhook className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>Webhooks</span>
                  </Command.Item>
                  <Command.Item
                    value="API docs integration guide"
                    onSelect={() => goTo('/portal/merchants/docs')}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                  >
                    <BookOpen className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>API docs</span>
                  </Command.Item>
                </>
              ) : (
                <Command.Item
                  value="Book a parcel new pickup"
                  onSelect={() => goTo('/portal/book')}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                >
                  <Plus className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <span>Book a parcel</span>
                </Command.Item>
              )}
              <Command.Item
                value="Track a parcel live lookup"
                onSelect={() => goTo('/portal/tracking')}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
              >
                <MapPin className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                <span>Track a parcel</span>
              </Command.Item>
              <Command.Item
                value="Notifications alerts updates"
                onSelect={() => goTo('/notifications')}
                className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
              >
                <Bell className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                <span>Notifications</span>
              </Command.Item>
              {!isMerchant && (
                <Command.Item
                  value="Become a merchant apply business account"
                  onSelect={() => goTo('/portal/merchants/apply')}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                >
                  <Store className="size-4 text-primary" strokeWidth={1.5} aria-hidden="true" />
                  <span>Become a merchant</span>
                </Command.Item>
              )}
            </Command.Group>

            {parcels.length > 0 && (
              <Command.Group heading={isMerchant ? 'Your orders' : 'Your parcels'} className="mt-1 px-2 py-1.5 text-xs font-medium text-text-subtle">
                {parcels.map((p) => {
                  const rowId = p.parcel_id || p.id;
                  const city = p.dropoff_city || p.dropoff?.city;
                  const searchValue = [p.tracking_number, p.merchant_reference, p.recipient_name, city, p.item_description, p.status]
                    .filter(Boolean)
                    .join(' ');
                  const subtitle = [p.merchant_reference, p.recipient_name, city].filter(Boolean).join(', ');
                  return (
                    <Command.Item
                      key={p.tracking_number}
                      value={searchValue}
                      onSelect={() =>
                        goTo(`/portal/tracking/${encodeURIComponent(p.tracking_number)}`, rowId ? { parcelId: rowId } : undefined)
                      }
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm text-text aria-selected:bg-surface-subtle"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Package className="size-4 shrink-0 text-text-muted" strokeWidth={1.5} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-semibold tabular-nums text-text">
                            {p.tracking_number}
                          </p>
                          <p className="truncate text-xs text-text-muted">
                            {subtitle || 'View parcel journey'}
                          </p>
                        </div>
                      </div>
                      <Badge variant="neutral" className="shrink-0 text-xs">
                        {statusLabel(p.status)}
                      </Badge>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
