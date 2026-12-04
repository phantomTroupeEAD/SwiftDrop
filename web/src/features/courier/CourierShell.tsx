import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  LogOut,
  Package,
  QrCode,
  RefreshCw,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { NotificationBell } from '@/shared/components/NotificationBell';
import { ThemeToggle } from '@/shared/components/ThemeToggle';
import { Button } from '@/shared/components/ui/button';
import { SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import type { CourierTab } from './courierStore';

export function CourierShell({
  activeTab,
  onTabChange,
  shift,
  stopCount,
  isOnline,
  pendingSyncCount,
  isSyncing,
  onSyncNow,
  sunlightMode,
  floatingBar,
  children,
}: {
  activeTab: CourierTab;
  onTabChange: (tab: CourierTab) => void;
  shift: string;
  stopCount: number;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  onSyncNow: () => void;
  sunlightMode: boolean;
  floatingBar?: ReactNode;
  children: ReactNode;
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const isOnShift = shift === 'ON_SHIFT' || shift === 'ON_DUTY';

  const navItems: { id: CourierTab; label: string; Icon: typeof Package; badge?: number }[] = [
    { id: 'stops', label: 'Stops', Icon: Package, badge: stopCount > 0 ? stopCount : undefined },
    { id: 'scan', label: 'Scan', Icon: QrCode },
    {
      id: 'activity',
      label: 'Activity',
      Icon: ClipboardCheck,
      badge: pendingSyncCount > 0 ? pendingSyncCount : undefined,
    },
    { id: 'shift', label: 'Shift', Icon: UserCheck },
  ];

  const chromeBorder = sunlightMode ? 'border-border-strong' : 'border-border';

  return (
    <div
      data-role="COURIER"
      data-sunlight={sunlightMode ? 'true' : undefined}
      className="flex min-h-dvh flex-col bg-canvas text-text"
    >
      {/* Minimal Transit Precision Top Bar (56px, quiet hairline chrome) */}
      <header
        className={`sticky top-0 z-30 border-b ${chromeBorder} bg-surface/90 backdrop-blur-md`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <SwiftDropLogoMark className="size-8 shrink-0 rounded-lg" />
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm font-semibold tracking-tight text-text hidden sm:inline">
                SwiftDrop
              </span>
              <span className="text-border hidden sm:inline" aria-hidden="true">
                /
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onTabChange('shift')}
                className="h-8 gap-2 rounded-full px-2.5 text-xs font-medium text-text hover:bg-surface-subtle tp-press"
                aria-label="Manage shift status"
              >
                <span className="relative flex size-2 shrink-0" aria-hidden="true">
                  {isOnShift && (
                    <span className="tp-radar-ring absolute inline-flex h-full w-full rounded-full bg-status-success-ink opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex size-2 rounded-full ${
                      isOnShift ? 'bg-status-success-ink' : 'bg-text-subtle'
                    }`}
                  />
                </span>
                <span>{isOnShift ? 'On shift' : shift ? 'Off shift' : 'Loading…'}</span>
              </Button>

              {pendingSyncCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!isOnline || isSyncing}
                  onClick={onSyncNow}
                  className="h-8 gap-1.5 rounded-full bg-status-warning-bg px-2.5 text-xs font-medium text-status-warning-ink hover:bg-status-warning-bg/80 tp-press"
                >
                  <RefreshCw
                    className={`size-3 ${isSyncing ? 'animate-spin' : ''}`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="font-mono tabular-nums">
                    {isSyncing ? 'Syncing…' : `Sync ${pendingSyncCount}`}
                  </span>
                </Button>
              ) : !isOnline ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-status-warning-bg px-2.5 py-1 text-xs font-medium text-status-warning-ink">
                  <WifiOff className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  Offline
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 rounded-full text-text-muted hover:bg-surface-subtle hover:text-text tp-press"
              aria-label="Sign out"
              onClick={() => {
                logout();
                navigate('/auth/login');
              }}
            >
              <LogOut className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Field Content Area */}
      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl flex-1 px-4 pb-36 pt-5 sm:px-6"
      >
        {children}
      </main>

      {/* Contextual Floating Batch Bar (sits cleanly above bottom dock) */}
      {floatingBar && (
        <div className="fixed inset-x-0 bottom-20 z-30 px-4 sm:px-6 pointer-events-none">
          <div className="mx-auto max-w-xl pointer-events-auto tp-fade-up">{floatingBar}</div>
        </div>
      )}

      {/* Fixed Minimal Mobile App Bottom Dock (>=48px touch targets) */}
      <nav
        aria-label="Courier app navigation"
        className={`fixed inset-x-0 bottom-0 z-30 border-t ${chromeBorder} bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]`}
      >
        <div className="mx-auto grid h-16 max-w-xl grid-cols-4 px-2">
          {navItems.map(({ id, label, Icon, badge }) => {
            const isActive = activeTab === id;
            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                onClick={() => onTabChange(id)}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`courier-tab-${id}`}
                className={`relative flex h-full min-h-12 flex-col items-center justify-center gap-1 rounded-none px-1 text-xs font-medium hover:bg-transparent tp-press ${
                  isActive ? 'text-primary' : 'text-text-subtle hover:text-text'
                }`}
              >
                {/* Crisp top hairline active indicator */}
                {isActive && (
                  <span
                    className="absolute top-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                )}
                <div
                  className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                    isActive ? 'bg-primary-tint' : 'bg-transparent'
                  }`}
                >
                  <Icon className="size-4" strokeWidth={isActive ? 2 : 1.5} aria-hidden="true" />
                  {badge !== undefined && (
                    <span className="absolute -right-0.5 -top-1 grid min-w-4 place-items-center rounded-full bg-primary px-1 font-mono text-xs font-semibold tabular-nums leading-4 text-primary-foreground">
                      {badge}
                    </span>
                  )}
                </div>
                <span className={isActive ? 'font-semibold' : 'font-normal'}>{label}</span>
              </Button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
