import React from 'react';
import { useAuth } from '@/app/providers/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import {
  LogOut,
  Shield,
  Users,
  Truck,
  Store,
  User,
} from 'lucide-react';
import { SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import { ThemeToggle } from '@/shared/components/ThemeToggle';
import { Role } from '@/shared/types/auth';
import { NotificationBell } from '@/shared/components/NotificationBell';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';

interface DashboardLayoutProps {
  children: React.ReactNode;
  activeRole: Role;
  title: string;
  subtitle: string;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  activeRole,
  title,
  subtitle,
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    void logout();
    navigate('/auth/login');
  };

  const roleConfigs: Record<
    Role,
    { path: string; label: string; variant: 'default' | 'secondary' | 'success' | 'warning'; icon: React.ReactNode }
  > = {
    ADMIN: {
      path: '/admin/dashboard',
      label: 'Admin',
      variant: 'secondary',
      icon: <Shield size={14} strokeWidth={1.75} aria-hidden="true" />,
    },
    DISPATCHER: {
      path: '/dispatcher/dashboard',
      label: 'Dispatcher',
      variant: 'secondary',
      icon: <Users size={14} strokeWidth={1.75} aria-hidden="true" />,
    },
    COURIER: {
      path: '/courier/dashboard',
      label: 'Courier',
      variant: 'success',
      icon: <Truck size={14} strokeWidth={1.75} aria-hidden="true" />,
    },
    MERCHANT: {
      path: '/merchant/dashboard',
      label: 'Merchant',
      variant: 'warning',
      icon: <Store size={14} strokeWidth={1.75} aria-hidden="true" />,
    },
    CUSTOMER: {
      path: '/customer/dashboard',
      label: 'Customer',
      variant: 'secondary',
      icon: <User size={14} strokeWidth={1.75} aria-hidden="true" />,
    },
  };

  const currentCfg = roleConfigs[activeRole];

  return (
    <div data-role={activeRole} className="flex min-h-screen flex-col bg-canvas text-text antialiased">
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex items-center gap-3 sm:gap-5">
            <Link to={currentCfg.path} className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-text">
              <SwiftDropLogoMark />
              <span className="hidden sm:inline">SwiftDrop</span>
            </Link>
            <div className="hidden h-5 w-px bg-border sm:block" />
            <Badge variant={currentCfg.variant} showDot={false} className="gap-1.5">
              {currentCfg.icon}
              <span>{currentCfg.label} Console</span>
            </Badge>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle variant="outline" />
            <NotificationBell />
            <div className="hidden h-5 w-px bg-border sm:block" />
            <div className="hidden text-right sm:block">
              <div className="text-xs font-semibold text-text">
                {user?.display_name || user?.email || 'Authenticated User'}
              </div>
              <div className="font-mono text-xs text-text-muted">
                {user?.email || 'user@swiftdrop.local'}
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLogout}
              title="Sign out"
              className="tp-press min-h-11 sm:min-h-9"
            >
              <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="tp-fade-up mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-8">
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-surface p-5 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-semibold tracking-tight text-text sm:text-2xl">
              {title}
            </h1>
            <p className="text-xs text-text-muted">{subtitle}</p>
          </div>
        </div>
        {children}
      </main>

      <footer className="border-t border-border px-6 py-4 text-center text-xs text-text-muted">
        © 2026 SwiftDrop Logistics Inc. All rights reserved.
      </footer>
    </div>
  );
};
