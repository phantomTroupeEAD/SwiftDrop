import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { EmptyStateVector } from '@/shared/components/vectors/TransitVectors';
import { useNotifications, InAppNotification } from '@/app/providers/NotificationContext';
import { cn } from '@/shared/lib/utils';

export function formatRelativeTime(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (isNaN(diffSec) || diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  } catch {
    return '';
  }
}

export const NotificationBell: React.FC = () => {
  const { notifications, unreadCount, isConnected, markAsRead, markAllAsRead } = useNotifications();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative text-text-muted hover:text-text tp-press"
          aria-label={`Notifications (${unreadCount} unread)`}
          data-testid="notification-bell-btn"
        >
          <Bell className="size-4" aria-hidden="true" />
          {unreadCount > 0 && (
            <Badge
              variant="error"
              showDot={false}
              className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full text-xs leading-none flex items-center justify-center font-mono font-semibold tabular-nums"
              data-testid="notification-bell-count"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 sm:w-96 p-0 bg-surface border-border rounded-md">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border bg-surface-subtle">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-text">Notifications</span>
            <span
              className={cn(
                'size-1.5 rounded-full',
                isConnected ? 'bg-status-success-ink' : 'bg-border-strong'
              )}
              title={isConnected ? 'Live updates connected' : 'Connecting to live updates'}
              aria-hidden="true"
            />
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => markAllAsRead()}
              className="h-7 px-2 text-xs text-text-muted hover:text-text tp-press"
              data-testid="notification-mark-all-read"
            >
              <CheckCheck className="size-3.5 mr-1" aria-hidden="true" />
              Mark all read
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-border-subtle">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 px-4 text-center">
              <EmptyStateVector variant="no-parcels" className="w-28 h-20" />
              <p className="text-xs font-medium text-text">No notifications yet</p>
              <p className="text-xs text-text-muted">Live parcel and operational alerts appear here.</p>
            </div>
          ) : (
            notifications.slice(0, 25).map((n: InAppNotification) => (
              <DropdownMenuItem
                key={n.notification_id}
                onClick={() => markAsRead(n.notification_id)}
                className={cn(
                  'flex flex-col items-start gap-1 p-3.5 cursor-pointer rounded-none focus:bg-surface-active transition-colors',
                  !n.is_read ? 'bg-surface-subtle' : 'bg-surface'
                )}
              >
                <div className="flex items-center justify-between w-full gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {!n.is_read && (
                      <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    )}
                    <span className="text-xs font-semibold text-text truncate">
                      {n.title}
                    </span>
                  </div>
                  <span className="text-xs text-text-subtle shrink-0 font-mono tabular-nums">
                    {formatRelativeTime(n.created_at)}
                  </span>
                </div>
                <p className="text-xs text-text-muted line-clamp-2 text-left leading-relaxed">
                  {n.body}
                </p>
              </DropdownMenuItem>
            ))
          )}
        </div>

        <div className="p-2 border-t border-border bg-surface-subtle text-center">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="w-full h-8 text-xs font-medium text-text hover:text-text hover:bg-surface-active tp-press"
            data-testid="notification-view-all-btn"
          >
            <Link to="/notifications">View all notifications</Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
