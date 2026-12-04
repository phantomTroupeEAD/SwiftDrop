import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { BookOpen, Key, Webhook } from 'lucide-react';
import { PortalLayout } from '@/features/customer-merchant/portal/PortalLayout';

const tabs = [
  { to: '/portal/merchants/api-keys', label: 'API keys', Icon: Key },
  { to: '/portal/merchants/webhooks', label: 'Webhooks', Icon: Webhook },
  { to: '/portal/merchants/docs', label: 'API docs', Icon: BookOpen },
] as const;

export function MerchantDevelopersLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <PortalLayout title={title} subtitle={subtitle} profile="merchant">
      <div className="mb-6 space-y-4">
        <nav
          aria-label="Developer tools"
          className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
        >
          {tabs.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary-tint font-semibold text-primary'
                    : 'text-text-muted hover:bg-surface-subtle hover:text-text'
                }`
              }
            >
              <Icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs text-text-muted">
          Only needed if you are connecting an online store or ERP system. You can create orders and upload spreadsheets from <strong className="font-medium text-text">Orders</strong> without setting up API keys
        </div>
      </div>

      {children}
    </PortalLayout>
  );
}
