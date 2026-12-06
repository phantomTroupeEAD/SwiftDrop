import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import { useDarkTheme } from '@/shared/components/ThemeToggle';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { NotificationBell } from '@/shared/components/NotificationBell';
import { SwiftDropLoader } from '@/shared/components/vectors/SwiftDropLoader';
import { SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import { cn } from '@/shared/lib/utils';
import { UNAUTHORIZED_EVENT } from '../api';
import { useBodyRole } from '../admin-console/useBodyRole';
import { ForbiddenPage } from './OpsPages';
import { OpsCommandPalette } from './OpsCommandPalette';
import { getBoard } from '../dispatch/dispatchApi';
import { listMerchants } from '../merchants/merchantsApi';
import { homePathFor, isOpsRole, itemForPath, navFor, type OpsGroup, type OpsNavItem, type OpsRole } from './opsNav';
import { useSessionKeepAlive } from './useSessionKeepAlive';

// Ops workspace shell for ADMIN and DISPATCHER (route /ops/*). `data-role` applies the role's
// preset from index.css (AGENTS.md Rule 6). The menu lists only the pages this role can open.
// Sessions: the access token stays in memory (AuthContext) and is renewed through the HttpOnly
// refresh cookie before it expires; if the renewal fails the user goes back to sign-in.

const GROUPS: OpsGroup[] = ['Overview', 'Operations', 'Administration'];

function OpsSidebarNav({
  role,
  items,
  isActive,
  onNavigate,
  testIdPrefix,
  ariaLabel,
  navTestId,
  badges,
}: {
  role: OpsRole;
  items: OpsNavItem[];
  isActive: (item: OpsNavItem) => boolean;
  onNavigate?: () => void;
  testIdPrefix: string;
  ariaLabel: string;
  navTestId?: string;
  badges?: Partial<Record<string, number>>;
}) {
  return (
    <>
      <Link
        to={homePathFor(role)}
        onClick={onNavigate}
        className="flex items-center gap-2.5 px-2 font-display text-lg font-semibold tracking-tight text-text"
      >
        <SwiftDropLogoMark className="border border-border" />
        <span>SwiftDrop</span>
      </Link>
      <span className="mx-2 self-start rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-text-muted">
        {role === 'ADMIN' ? 'Admin' : 'Dispatcher'}
      </span>
      <nav aria-label={ariaLabel} data-testid={navTestId} className="grid gap-5">
        {GROUPS.map((group) => {
          const rows = items.filter((item) => item.group === group);
          if (rows.length === 0) return null;
          return (
            <div key={group} className="grid gap-1">
              {group !== 'Overview' && (
                <p className="px-3 pb-1 text-xs font-medium tracking-wide text-text-subtle">{group}</p>
              )}
              {rows.map((item) => {
                const active = isActive(item);
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`${testIdPrefix}-${item.id}`}
                    className={cn(
                      'tp-press flex min-h-10 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-primary-tint font-semibold text-primary'
                        : 'text-text-muted hover:bg-surface-subtle hover:text-text',
                    )}
                  >
                    <item.icon size={16} strokeWidth={1.5} aria-hidden="true" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {badges?.[item.id] ? (
                      <Badge
                        variant={item.id === 'failed-deliveries' || item.id === 'merchants' ? 'warning' : 'neutral'}
                        showDot={false}
                        className="font-mono text-xs tabular-nums"
                      >
                        {badges[item.id]}
                      </Badge>
                    ) : !item.built ? (
                      <Badge variant="neutral" showDot={false}>
                        Soon
                      </Badge>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
    </>
  );
}

export const OpsLayout: React.FC = () => {
  const { user, accessToken, isAuthenticated, isRestoringSession, refreshSession, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isDark, toggleTheme] = useDarkTheme();

  const boardBadgeQuery = useQuery({
    queryKey: ['dispatch-board', accessToken], // shared with AdminOverviewPanel so one request serves both
    enabled: Boolean(accessToken && isAuthenticated && user && isOpsRole(user.role)),
    staleTime: 30_000,
    refetchInterval: 45_000,
    retry: false,
    queryFn: () => getBoard(accessToken),
  });

  const pendingMerchantsQuery = useQuery({
    queryKey: ['merchants-pending', accessToken], // shared with AdminOverviewPanel
    enabled: Boolean(accessToken && isAuthenticated && user?.role === 'ADMIN'),
    staleTime: 30_000,
    refetchInterval: 45_000,
    retry: false,
    queryFn: () => listMerchants(accessToken, 'PENDING', 1, 5),
  });

  const sidebarBadges: Partial<Record<string, number>> = {
    dispatch: boardBadgeQuery.data?.parcels.length || undefined,
    'failed-deliveries':
      boardBadgeQuery.data?.parcels.filter((p) => p.status === 'ATTEMPT_FAILED').length || undefined,
    merchants:
      user?.role === 'ADMIN' ? pendingMerchantsQuery.data?.meta.total_items || undefined : undefined,
  };

  // Close mobile drawer on route navigation
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  // Global Cmd+K / Ctrl+K shortcut to open in-place Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const endSession = useCallback(() => {
    void logout();
    navigate('/auth/login', { replace: true });
  }, [logout, navigate]);
  const endSessionRef = useRef(endSession);
  endSessionRef.current = endSession;

  // Dialogs and menus render in a portal on <body>: give them the role palette too.
  useBodyRole(user && isOpsRole(user.role) ? user.role : 'PUBLIC');

  // Renew the in-memory token shortly before it expires.
  useSessionKeepAlive(accessToken, refreshSession, () => endSessionRef.current());

  // A 401 from any admin call means the access token expired early: renew once, or sign out.
  useEffect(() => {
    const onUnauthorized = () => {
      void refreshSession().then((u) => {
        if (!u) endSessionRef.current();
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener('UNAUTHORIZED_EVENT', onUnauthorized);
  }, [refreshSession]);

  if (isRestoringSession) {
    return (
      <div data-role="PUBLIC">
        <SwiftDropLoader label="Restoring your session…" />
      </div>
    );
  }
  if (!isAuthenticated || !user) return <Navigate to="/auth/login" replace />;
  if (!isOpsRole(user.role)) return <Navigate to="/dashboard" replace />;

  const role = user.role;
  const items = navFor(role);
  const current = itemForPath(location.pathname);
  const blocked = current !== undefined && !current.roles.includes(role);
  const isActive = (item: OpsNavItem) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);

  return (
    <div data-role={role} className="flex min-h-screen bg-canvas text-sm text-text">
      <aside className="hidden w-60 shrink-0 flex-col gap-5 border-r border-border bg-surface px-3 py-5 text-text lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <OpsSidebarNav
          role={role}
          items={items}
          isActive={isActive}
          testIdPrefix="ops-nav"
          ariaLabel="Ops menu"
          navTestId="ops-sidebar"
          badges={sidebarBadges}
        />
      </aside>

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent
          className="fixed inset-y-0 left-0 top-0 flex h-full w-72 max-w-xs translate-x-0 translate-y-0 flex-col gap-5 overflow-y-auto rounded-none rounded-r-lg border-y-0 border-l-0 border-r border-border bg-surface p-4 text-text"
          data-testid="ops-mobile-drawer"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Operations navigation</DialogTitle>
            <DialogDescription>Switch between operations and administration screens.</DialogDescription>
          </DialogHeader>
          <OpsSidebarNav
            role={role}
            items={items}
            isActive={isActive}
            onNavigate={() => setDrawerOpen(false)}
            testIdPrefix="ops-menu"
            ariaLabel="Mobile ops menu"
            badges={sidebarBadges}
          />
        </DialogContent>
      </Dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-surface">
          <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:px-10">
            <div className="flex items-center gap-3">
              <div className="lg:hidden">
                <Button
                  type="button"
                  variant="outline"
                  className="tp-press min-h-11"
                  onClick={() => setDrawerOpen(true)}
                  data-testid="ops-menu-btn"
                  aria-label="Open menu"
                >
                  <Menu size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>Menu</span>
                </Button>
              </div>
              <Link
                to={homePathFor(role)}
                className="flex items-center gap-2 font-display text-base font-semibold tracking-tight lg:hidden"
              >
                <SwiftDropLogoMark className="size-7" />
                <span>SwiftDrop</span>
              </Link>
              <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-xs text-text-muted sm:flex">
                <span>Ops</span>
                <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
                <span className="font-medium text-text">{current?.label ?? 'Workspace'}</span>
              </nav>
              <Badge variant="secondary" data-testid="ops-role-badge">
                {role === 'ADMIN' ? 'Admin' : 'Dispatcher'}
              </Badge>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="tp-press hidden min-h-9 gap-2 text-text-muted md:inline-flex"
                onClick={() => setPaletteOpen(true)}
                aria-label="Quick search and jump"
                data-testid="ops-quick-lookup"
              >
                <Search size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>Quick jump</span>
                <kbd className="rounded-sm border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-xs tabular-nums text-text-muted">
                  ⌘K
                </kbd>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="tp-press min-h-11 min-w-11 sm:min-h-9 sm:min-w-9"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                data-testid="ops-theme-toggle"
              >
                <span className="relative grid size-4 place-items-center" aria-hidden="true">
                  <Sun
                    size={16}
                    strokeWidth={1.5}
                    className={
                      isDark
                        ? 'rotate-0 scale-100 opacity-100 transition-[transform,opacity] duration-200'
                        : 'absolute -rotate-90 scale-0 opacity-0 transition-[transform,opacity] duration-200'
                    }
                  />
                  <Moon
                    size={16}
                    strokeWidth={1.5}
                    className={
                      !isDark
                        ? 'rotate-0 scale-100 opacity-100 transition-[transform,opacity] duration-200'
                        : 'absolute rotate-90 scale-0 opacity-0 transition-[transform,opacity] duration-200'
                    }
                  />
                </span>
              </Button>
              <NotificationBell />
              <div className="hidden text-right leading-tight sm:block">
                <div className="font-medium">{user.display_name || user.email}</div>
                {user.display_name && <div className="text-xs text-text-muted">{user.email}</div>}
              </div>
              <Button
                type="button"
                variant="outline"
                className="tp-press min-h-11 sm:min-h-9"
                onClick={endSession}
                data-testid="ops-signout-btn"
              >
                <LogOut size={15} strokeWidth={1.5} aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-8 sm:py-8 lg:px-10">
          <div className="tp-fade-up mx-auto grid w-full min-w-0 max-w-screen-2xl gap-5">{blocked ? <ForbiddenPage /> : <Outlet />}</div>
        </main>
      </div>

      <OpsCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} items={items} />
    </div>
  );
};
