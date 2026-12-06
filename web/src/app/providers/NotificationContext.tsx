import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from './AuthContext';
import { queryClient } from './QueryProvider';
import { useNotificationStream, InAppNotification } from '../hooks/useNotificationStream';
import { usePortalStore } from '@/shared/stores/portalStore';

export type { InAppNotification };

export interface NotificationContextType {
  notifications: InAppNotification[];
  unreadCount: number;
  isConnected: boolean;
  markAsRead: (notificationId: string) => void;
  markAllAsRead: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

type ApiNotification = Omit<InAppNotification, 'notification_id'> & {
  id?: string;
  notification_id?: string;
};

function normalizeNotification(raw: ApiNotification): InAppNotification | null {
  const id = raw.notification_id || raw.id;
  if (!id) return null;
  return {
    notification_id: id,
    user_id: raw.user_id,
    tenant_id: raw.tenant_id,
    event_type: raw.event_type,
    aggregate_id: raw.aggregate_id,
    title: raw.title,
    body: raw.body,
    metadata: raw.metadata,
    is_read: Boolean(raw.is_read),
    created_at: raw.created_at,
  };
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accessToken, isAuthenticated, user } = useAuth();
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  // Track IDs and unread counts so initial REST/SSE hydration never double-counts
  // unreadCount or fires toasts for pre-existing notifications.
  const knownIdsRef = useRef<Set<string>>(new Set());
  const unreadInStateRef = useRef<number>(0);
  const serverUnreadRef = useRef<number>(0);

  // Reset notification state whenever the authenticated user changes or signs out.
  useEffect(() => {
    knownIdsRef.current.clear();
    unreadInStateRef.current = 0;
    serverUnreadRef.current = 0;
    setNotifications([]);
    setUnreadCount(0);

    if (!isAuthenticated || !accessToken) return;

    const controller = new AbortController();
    void fetch('/api/v1/notifications?limit=50', {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as { data?: ApiNotification[] } | null;
        if (!Array.isArray(body?.data) || controller.signal.aborted) return;
        const loaded = body.data
          .map(normalizeNotification)
          .filter((item): item is InAppNotification => item !== null);
        setNotifications((prev) => {
          const byId = new Map<string, InAppNotification>();
          for (const item of prev) byId.set(item.notification_id, item);
          for (const item of loaded) {
            if (!byId.has(item.notification_id)) byId.set(item.notification_id, item);
            knownIdsRef.current.add(item.notification_id);
          }
          const next = Array.from(byId.values()).sort(
            (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
          );
          unreadInStateRef.current = next.filter((n) => !n.is_read).length;
          return next;
        });
      })
      .catch(() => {
        // Non-blocking: SSE stream still hydrates unread notifications.
      });

    return () => controller.abort();
  }, [isAuthenticated, accessToken, user?.id]);

  const handleNotification = useCallback((incoming: InAppNotification) => {
    const alreadyKnown = knownIdsRef.current.has(incoming.notification_id);
    knownIdsRef.current.add(incoming.notification_id);

    setNotifications((prev) => {
      if (prev.some((n) => n.notification_id === incoming.notification_id)) {
        return prev;
      }
      const next = [incoming, ...prev].sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
      );
      unreadInStateRef.current = next.filter((n) => !n.is_read).length;
      return next;
    });

    if (incoming.event_type?.startsWith('parcel.')) {
      void queryClient.invalidateQueries({ queryKey: ['parcels'] });
      void queryClient.invalidateQueries({ queryKey: ['parcel-detail'] });
    }

    if (alreadyKnown || incoming.is_read) return;

    if (unreadInStateRef.current <= serverUnreadRef.current) {
      return;
    }

    serverUnreadRef.current += 1;
    setUnreadCount((c) => c + 1);

    const createdMs = Date.parse(incoming.created_at);
    const isFreshLiveEvent = Number.isFinite(createdMs) && Date.now() - createdMs < 90_000;
    const store = usePortalStore.getState();
    if (!isFreshLiveEvent || store.seenToastIds.includes(incoming.notification_id)) return;
    store.markToastSeen(incoming.notification_id);
    toast(incoming.title, {
      id: incoming.notification_id,
      description: incoming.body,
    });
  }, []);

  const handleUnreadCount = useCallback((count: number) => {
    serverUnreadRef.current = count;
    setUnreadCount(count);
  }, []);

  const { isConnected } = useNotificationStream({
    token: accessToken,
    enabled: isAuthenticated,
    onNotification: handleNotification,
    onUnreadCount: handleUnreadCount,
  });

  const markAsRead = useCallback(
    (notificationId: string) => {
      let decremented = false;
      setNotifications((prev) => {
        const next = prev.map((n) => {
          if (n.notification_id === notificationId && !n.is_read) {
            decremented = true;
            return { ...n, is_read: true };
          }
          return n;
        });
        unreadInStateRef.current = next.filter((n) => !n.is_read).length;
        return next;
      });
      if (decremented) {
        serverUnreadRef.current = Math.max(0, serverUnreadRef.current - 1);
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      if (accessToken) {
        void fetch(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
        }).catch(() => {});
      }
    },
    [accessToken],
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    unreadInStateRef.current = 0;
    serverUnreadRef.current = 0;
    setUnreadCount(0);
    if (accessToken) {
      void fetch('/api/v1/notifications/read-all', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      }).catch(() => {});
    }
  }, [accessToken]);

  const value: NotificationContextType = {
    notifications,
    unreadCount,
    isConnected,
    markAsRead,
    markAllAsRead,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextType {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
