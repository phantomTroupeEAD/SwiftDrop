import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, CheckCheck, ExternalLink } from 'lucide-react';
import { ThemeToggle } from '@/shared/components/ThemeToggle';
import { useAuth } from '@/app/providers/AuthContext';
import { useNotifications, InAppNotification } from '@/app/providers/NotificationContext';
import { formatRelativeTime, NotificationBell } from '@/shared/components/NotificationBell';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Card } from '@/shared/components/ui/card';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/shared/components/ui/tabs';
import { EmptyStateVector, SwiftDropLogoMark } from '@/shared/components/vectors/TransitVectors';
import { PortalLayout } from '@/features/customer-merchant/portal/PortalLayout';
import { extractTrackingNumber } from '@/features/customer-merchant/portal/api';
import { cn } from '@/shared/lib/utils';

function getBadgeVariant(
  eventType: string
): 'default' | 'secondary' | 'neutral' | 'active' | 'success' | 'warning' | 'error' {
  const lower = eventType.toLowerCase();
  if (lower.includes('delivered') || lower.includes('completed') || lower.includes('approved')) {
    return 'success';
  }
  if (lower.includes('failed') || lower.includes('cancelled') || lower.includes('rejected')) {
    return 'error';
  }
  if (
    lower.includes('warning') ||
    lower.includes('delayed') ||
    lower.includes('attention') ||
    lower.includes('attempt_failed')
  ) {
    return 'warning';
  }
  if (
    lower.includes('in_transit') ||
    lower.includes('out_for_delivery') ||
    lower.includes('assigned') ||
    lower.includes('picked_up')
  ) {
    return 'active';
  }
  return 'neutral';
}

function formatEventType(eventType: string): string {
  if (!eventType) return 'Event';
  const cleaned = eventType.replace(/\.v\d+$/i, '').replace(/[._]/g, ' ').trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

function NotificationSkeletonList() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading notifications">
      {[0, 1, 2].map((idx) => (
        <Card key={idx} className="p-4 border-border bg-surface rounded-md">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-2.5 flex-1">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3.5 w-full" />
            </div>
            <Skeleton className="h-8 w-24 shrink-0" />
          </div>
        </Card>
      ))}
    </div>
  );
}

function EmptyState({ isFiltered }: { isFiltered: boolean }) {
  return (
    <Card className="p-8 sm:p-12 text-center bg-surface border-border rounded-md tp-fade-up">
      <div className="flex flex-col items-center justify-center gap-3">
        <EmptyStateVector variant="no-parcels" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-text">
            {isFiltered ? 'No unread notifications' : 'No notifications yet'}
          </h3>
          <p className="text-xs text-text-muted max-w-sm mx-auto leading-relaxed">
            {isFiltered
              ? 'You have read all notifications. Switch to All to view past activity.'
              : 'Operational alerts, parcel milestones, and delivery updates will appear here in real time.'}
          </p>
        </div>
      </div>
    </Card>
  );
}

function NotificationItem({
  notification,
  isCustomerOrMerchant,
  onMarkAsRead,
}: {
  notification: InAppNotification;
  isCustomerOrMerchant: boolean;
  onMarkAsRead: (id: string) => void;
}) {
  const trackingNumber =
    (typeof notification.metadata?.tracking_number === 'string'
      ? extractTrackingNumber(notification.metadata.tracking_number)
      : undefined) ||
    extractTrackingNumber(notification.aggregate_id) ||
    extractTrackingNumber(notification.body);

  const trackingPath = trackingNumber
    ? isCustomerOrMerchant
      ? `/portal/tracking/${encodeURIComponent(trackingNumber)}`
      : `/track/${encodeURIComponent(trackingNumber)}`
    : undefined;

  return (
    <Card
      key={notification.notification_id}
      className={cn(
        'p-4 border-border rounded-md tp-card-interactive tp-fade-up',
        !notification.is_read ? 'bg-surface-subtle' : 'bg-surface'
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {!notification.is_read && (
              <span className="size-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
            )}
            <Badge variant={getBadgeVariant(notification.event_type)}>
              {formatEventType(notification.event_type)}
            </Badge>
            {!notification.is_read && (
              <Badge variant="active" showDot={false}>
                New
              </Badge>
            )}
            <span className="text-xs text-text-subtle font-mono tabular-nums">
              {formatRelativeTime(notification.created_at)}
            </span>
          </div>
          <h3 className="text-sm font-semibold text-text leading-snug">
            {notification.title}
          </h3>
          <p className="text-xs text-text-muted whitespace-pre-wrap leading-relaxed">
            {notification.body}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pt-1 sm:pt-0">
          {trackingPath && (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 rounded-full px-3.5 text-xs tp-press"
              onClick={() => {
                if (!notification.is_read) onMarkAsRead(notification.notification_id);
              }}
            >
              <Link to={trackingPath}>
                <ExternalLink className="size-3.5 mr-1.5" aria-hidden="true" />
                View parcel
              </Link>
            </Button>
          )}
          {!notification.is_read && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onMarkAsRead(notification.notification_id)}
              className="h-9 rounded-full px-3 text-xs text-text-muted hover:text-text hover:bg-surface-active tp-press"
            >
              <Check className="size-3.5 mr-1.5" aria-hidden="true" />
              Mark as read
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const { notifications, unreadCount, isConnected, markAsRead, markAllAsRead } = useNotifications();
  const [isHydrating, setIsHydrating] = useState(true);

  useEffect(() => {
    if (isConnected || notifications.length > 0) {
      setIsHydrating(false);
      return;
    }
    const timer = window.setTimeout(() => setIsHydrating(false), 350);
    return () => window.clearTimeout(timer);
  }, [isConnected, notifications.length]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.is_read),
    [notifications]
  );

  const content = (
    <div className="space-y-5 tp-fade-up">
      {/* Header bar with title, SSE status, unread count badge, and 'Mark all as read' button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-base font-semibold text-text">Inbox</h2>
          {unreadCount > 0 ? (
            <Badge variant="error" showDot={false} className="font-mono tabular-nums">
              {unreadCount} unread
            </Badge>
          ) : (
            <Badge variant="neutral" showDot={false}>
              All caught up
            </Badge>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs text-text-subtle">
            <span
              className={cn(
                'size-2 rounded-full',
                isConnected ? 'bg-status-success-ink' : 'bg-border-strong'
              )}
              aria-hidden="true"
            />
            {isConnected ? 'Live' : 'Syncing'}
          </span>
        </div>

        {unreadCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAllAsRead()}
            className="text-xs self-start sm:self-auto tp-press"
          >
            <CheckCheck className="size-3.5 mr-1.5" aria-hidden="true" />
            Mark all as read
          </Button>
        )}
      </div>

      {/* Tabs for filtering: 'All' and 'Unread' */}
      <Tabs defaultValue="all" className="w-full space-y-4">
        <div className="flex items-center justify-between">
          <TabsList>
            <TabsTrigger value="all" className="tabular-nums">
              All ({notifications.length})
            </TabsTrigger>
            <TabsTrigger value="unread" className="tabular-nums">
              Unread ({unreadCount})
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="all" className="space-y-3">
          {isHydrating ? (
            <NotificationSkeletonList />
          ) : notifications.length === 0 ? (
            <EmptyState isFiltered={false} />
          ) : (
            notifications.map((n) => (
              <NotificationItem
                key={n.notification_id}
                notification={n}
                isCustomerOrMerchant={user?.role === 'CUSTOMER' || user?.role === 'MERCHANT'}
                onMarkAsRead={markAsRead}
              />
            ))
          )}
        </TabsContent>

        <TabsContent value="unread" className="space-y-3">
          {isHydrating ? (
            <NotificationSkeletonList />
          ) : unreadNotifications.length === 0 ? (
            <EmptyState isFiltered={true} />
          ) : (
            unreadNotifications.map((n) => (
              <NotificationItem
                key={n.notification_id}
                notification={n}
                isCustomerOrMerchant={user?.role === 'CUSTOMER' || user?.role === 'MERCHANT'}
                onMarkAsRead={markAsRead}
              />
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  );

  if (
    user?.role === 'ADMIN' ||
    user?.role === 'DISPATCHER' ||
    user?.role === 'COURIER'
  ) {
    const backPath =
      user.role === 'COURIER' ? '/courier/dashboard' : '/ops/dispatch';

    return (
      <div
        data-role={user.role}
        className="min-h-screen bg-canvas text-text flex flex-col antialiased"
      >
        <header className="sticky top-0 z-20 border-b border-border bg-surface">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                to={backPath}
                className="inline-flex items-center gap-2 font-display text-base font-semibold tracking-tight text-text tp-press"
              >
                <SwiftDropLogoMark />
                <span className="hidden sm:inline">SwiftDrop</span>
              </Link>
              <Button asChild variant="ghost" size="sm" className="text-xs text-text-muted hover:text-text tp-press">
                <Link to={backPath}>
                  <ArrowLeft className="size-3.5 mr-1.5" aria-hidden="true" />
                  Workspace
                </Link>
              </Button>
            </div>

            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <div className="mb-6 space-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-text">
              Notifications
            </h1>
            <p className="text-sm text-text-muted">
              Review notifications and operational alerts.
            </p>
          </div>
          {content}
        </main>
      </div>
    );
  }

  return (
    <PortalLayout
      title="Notifications"
      profile={user?.role === 'MERCHANT' ? 'merchant' : 'customer'}
    >
      {content}
    </PortalLayout>
  );
};

export default NotificationsPage;
