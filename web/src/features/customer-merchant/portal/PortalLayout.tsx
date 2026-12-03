import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Menu } from 'lucide-react';
import { ThemeToggle } from '@/shared/components/ThemeToggle';
import { useAuth } from '@/app/providers/AuthContext';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/components/ui/dialog';
import { NotificationBell } from '@/shared/components/NotificationBell';
import { SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import { portalRequest, PortalError, statusLabel } from './api';

type PortalProfile = 'public' | 'customer' | 'merchant' | 'dispatcher' | 'courier';

export function PortalHeader({ profile, applicationStatus }: { profile: PortalProfile; applicationStatus?: string | null }) {
  const { user, logout, accessToken } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [lookup, setLookup] = useState<{ token: string; status: string | null }>();

  useEffect(() => {
    if (profile !== 'customer' || !accessToken || applicationStatus !== undefined) return;
    const token = accessToken;
    const controller = new AbortController();
    async function loadStatus() {
      try {
        const result = await portalRequest<{ status: string }>('/merchants/me', { token, signal: controller.signal });
        if (!controller.signal.aborted) setLookup({ token, status: result.status });
      } catch (error) {
        if (!controller.signal.aborted && error instanceof PortalError && error.status === 404) {
          setLookup({ token, status: null });
        }
      }
    }
    void loadStatus();
    window.addEventListener('focus', loadStatus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', loadStatus);
    };
  }, [profile, accessToken, applicationStatus]);

  const status = applicationStatus === undefined && lookup?.token === accessToken ? lookup?.status : applicationStatus;

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'inline-flex min-h-9 items-center rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
      isActive
        ? 'bg-primary-tint font-semibold text-primary'
        : 'text-text-muted hover:text-text',
    ].join(' ');

  const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'flex min-h-11 items-center rounded-full px-4 text-sm font-medium transition-colors',
      isActive
        ? 'bg-primary-tint font-semibold text-primary'
        : 'text-text-muted hover:bg-surface-subtle hover:text-text',
    ].join(' ');

  const renderNavLinks = (mobile = false) => {
    const linkCls = mobile ? mobileNavLinkClass : navLinkClass;
    const closeMobile = () => {
      if (mobile) setMobileNavOpen(false);
    };

    return (
      <>
        {(profile === 'customer' || profile === 'merchant') && (
          <NavLink to="/dashboard" end className={linkCls} onClick={closeMobile}>
            Home
          </NavLink>
        )}
        {profile === 'customer' && (
          <NavLink to="/portal/book" className={linkCls} onClick={closeMobile}>
            Book a parcel
          </NavLink>
        )}
        {profile === 'customer' && (
          <NavLink
            to={status === 'APPROVED' ? '/merchant/dashboard' : '/portal/merchants/apply'}
            className={linkCls}
            onClick={closeMobile}
          >
            {status === 'APPROVED'
              ? 'Open merchant dashboard'
              : status === null
                ? 'Apply for a merchant account'
                : 'View application'}
          </NavLink>
        )}
        {profile === 'merchant' && (
          <>
            <NavLink to="/portal/merchants/orders" className={linkCls} onClick={closeMobile}>
              Orders
            </NavLink>
            <NavLink to="/portal/merchants/api-keys" className={linkCls} onClick={closeMobile}>
              API keys
            </NavLink>
            <NavLink to="/portal/merchants/webhooks" className={linkCls} onClick={closeMobile}>
              Webhooks
            </NavLink>
            <NavLink to="/portal/merchants/docs" className={linkCls} onClick={closeMobile}>
              API docs
            </NavLink>
          </>
        )}
        {profile === 'customer' && (
          <NavLink to="/portal/tracking" className={linkCls} onClick={closeMobile}>
            My parcel tracking
          </NavLink>
        )}
        {profile === 'public' && (
          <NavLink to="/track" className={linkCls} onClick={closeMobile}>
            Track a parcel
          </NavLink>
        )}
        {profile === 'courier' && (
          <NavLink to="/courier/dashboard" end className={linkCls} onClick={closeMobile}>
            Delivery tasks
          </NavLink>
        )}
        {profile === 'dispatcher' && (
          <NavLink to="/dispatcher/dashboard" end className={linkCls} onClick={closeMobile}>
            Dispatch board
          </NavLink>
        )}
        {profile === 'public' && user && (
          <Link
            to="/dashboard"
            className={
              mobile
                ? 'flex min-h-11 items-center rounded-sm px-3 text-sm font-medium text-text-muted hover:bg-surface-subtle hover:text-text'
                : 'inline-flex min-h-10 items-center rounded-sm px-3 text-sm font-medium whitespace-nowrap text-text-muted hover:bg-surface-subtle hover:text-text'
            }
            onClick={closeMobile}
          >
            My dashboard
          </Link>
        )}
      </>
    );
  };

  return (
    <>
      <div
        aria-hidden="true"
        className="tp-top-nav-blur pointer-events-none fixed inset-x-0 top-0 z-30 h-24 opacity-100"
      />
      <div className="sticky top-4 z-40 mx-auto w-full max-w-screen-2xl px-4 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-4 rounded-full border border-border bg-surface px-4 py-2 shadow-sm sm:px-6">
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 rounded-full md:hidden"
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="size-5" aria-hidden="true" />
            </Button>
            <Link
              className="inline-flex items-center gap-2.5 font-display text-base font-semibold tracking-tight text-text"
              to={profile === 'public' ? '/' : '/dashboard'}
            >
              <SwiftDropLogoMark className="size-7 rounded-full" />
              <span>SwiftDrop</span>
            </Link>
          </div>

          <nav aria-label="Portal navigation" className="hidden items-center gap-1.5 md:flex">
            {renderNavLinks(false)}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            {user && <NotificationBell />}
            {user ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-2 rounded-full px-4 tp-press"
                onClick={() => {
                  logout();
                  navigate('/auth/login');
                }}
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            ) : (
              <Button asChild variant="outline" size="sm" className="h-9 gap-2 rounded-full px-4 tp-press">
                <Link to="/auth/login">
                  <LogIn className="size-4" aria-hidden="true" />
                  <span>Sign in</span>
                </Link>
              </Button>
            )}
          </div>
        </header>
      </div>

      <Dialog open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <DialogContent className="w-full max-w-xs p-5">
          <div className="flex items-center gap-2.5 border-b border-border pb-3">
            <SwiftDropLogoMark className="size-7 rounded-full" />
            <DialogTitle className="font-display text-base font-semibold">SwiftDrop</DialogTitle>
          </div>
          <DialogDescription className="sr-only">Portal navigation links</DialogDescription>
          <nav aria-label="Mobile portal navigation" className="flex flex-col gap-1 pt-2">
            {renderNavLinks(true)}
          </nav>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PortalFooter({ profile }: { profile: PortalProfile }) {
  return (
    <footer className="mt-auto border-t border-border bg-surface py-8">
      <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-4 px-4 text-sm text-text-muted sm:px-8 lg:px-12">
        <div className="flex items-center gap-2.5">
          <SwiftDropLogoMark className="size-7 rounded-full" />
          <span className="font-display font-semibold text-text">SwiftDrop</span>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <Link to="/" className="transition-colors hover:text-text">
            Home
          </Link>
          <Link to={profile === 'public' ? '/track' : '/portal/tracking'} className="transition-colors hover:text-text">
            Track
          </Link>
          {profile === 'customer' && (
            <Link to="/portal/book" className="transition-colors hover:text-text">
              Book a parcel
            </Link>
          )}
          {profile === 'merchant' && (
            <Link to="/portal/merchants/orders" className="transition-colors hover:text-text">
              Orders
            </Link>
          )}
        </div>
      </div>
    </footer>
  );
}

export function PortalLayout({
  title,
  subtitle,
  profile,
  children,
  applicationStatus,
}: {
  title: string;
  subtitle?: string;
  profile: PortalProfile;
  children: ReactNode;
  applicationStatus?: string | null;
}) {
  return (
    <div
      className="flex min-h-screen flex-col bg-canvas text-text transition-colors duration-150"
      data-profile={profile}
      data-role={profile.toUpperCase()}
    >
      <PortalHeader profile={profile} applicationStatus={applicationStatus} />
      <main className="mx-auto w-full max-w-screen-2xl flex-1 px-4 pb-16 pt-10 sm:px-8 lg:px-12" id="main-content">
        <div className="mb-8 space-y-2 tp-fade-up">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text sm:text-4xl">
            {title}
          </h1>
          {subtitle && (
            <p className="max-w-2xl text-sm text-text-muted sm:text-base">
              {subtitle}
            </p>
          )}
        </div>
        {children}
      </main>
      <PortalFooter profile={profile} />
    </div>
  );
}

export function PortalErrorMessage({ message }: { message: string }) {
  return message ? (
    <p
      role="alert"
      className="my-3 rounded-sm border border-status-error-border bg-status-error-bg px-3.5 py-2.5 text-sm text-status-error-ink"
    >
      {message}
    </p>
  ) : null;
}

const statusVariants: Record<string, 'neutral' | 'active' | 'success' | 'warning' | 'error'> = {
  ASSIGNED: 'active',
  PICKED_UP: 'active',
  IN_TRANSIT: 'active',
  OUT_FOR_DELIVERY: 'active',
  DELIVERED: 'success',
  APPROVED: 'success',
  ACTIVE: 'success',
  ATTEMPT_FAILED: 'warning',
  NEEDS_ATTENTION: 'warning',
  SUSPENDED: 'warning',
  RETURNED: 'warning',
  DELIVERY_FAILED: 'error',
  REJECTED: 'error',
  FAILED: 'error',
  CANCELLED: 'error',
};

const statusTones: Record<string, string> = {
  ASSIGNED: 'info',
  PICKED_UP: 'info',
  IN_TRANSIT: 'info',
  OUT_FOR_DELIVERY: 'info',
  DELIVERED: 'success',
  APPROVED: 'success',
  ACTIVE: 'success',
  ATTEMPT_FAILED: 'warning',
  NEEDS_ATTENTION: 'warning',
  SUSPENDED: 'warning',
  RETURNED: 'warning',
  DELIVERY_FAILED: 'error',
  REJECTED: 'error',
  FAILED: 'error',
  CANCELLED: 'error',
};

export function PortalStatus({ status, testId }: { status: string; testId?: string }) {
  const key = status.toUpperCase();
  const variant = statusVariants[key] ?? 'neutral';
  const tone = statusTones[key] ?? 'neutral';
  return (
    <Badge variant={variant} showDot data-tone={tone} data-testid={testId}>
      {statusLabel(status)}
    </Badge>
  );
}
