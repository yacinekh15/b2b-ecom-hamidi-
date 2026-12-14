"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { markNotificationsRead } from "@/app/actions/notifications";
import type { AppNotification } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";

type Ctx = {
  items: AppNotification[];
  unread: number;
  /** increases on every live notification (pages refresh on change) */
  liveTick: number;
  markRead: (ids?: number[]) => Promise<void>;
  /** sentence for one notification, in the user's language */
  text: (n: AppNotification) => string;
  /** where a notification leads */
  href: (n: AppNotification) => string;
};

const NotificationsContext = createContext<Ctx | null>(null);

export function useNotifications() {
  return useContext(NotificationsContext);
}

type Row = {
  id: number;
  kind: AppNotification["kind"];
  order_id: number | null;
  data: AppNotification["data"] | null;
  read_at: string | null;
  created_at: string;
};

/**
 * Holds the user's notifications and listens to new ones with Supabase
 * Realtime (table `notifications`, own rows only through RLS).
 */
export function NotificationsProvider({
  userId,
  staff,
  initial,
  initialUnread,
  children,
}: {
  userId: string;
  staff: boolean;
  initial: AppNotification[];
  initialUnread: number;
  children: React.ReactNode;
}) {
  const t = useTranslations("notifications");
  const ts = useTranslations("status");
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const [liveTick, setLiveTick] = useState(0);

  // New server data (navigation / refresh) replaces the local copy
  const [seen, setSeen] = useState({ initial, initialUnread });
  if (seen.initial !== initial || seen.initialUnread !== initialUnread) {
    setSeen({ initial, initialUnread });
    setItems(initial);
    setUnread(initialUnread);
  }

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let stopped = false;

    // Realtime must carry the user's token, otherwise RLS hides every row.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) void supabase.realtime.setAuth(session.access_token);
    });

    void supabase.auth.getSession().then(async ({ data }) => {
      if (stopped || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      if (stopped) return;
      channel = supabase
        .channel(`notifications:${userId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload) => {
            const r = payload.new as Row;
            const n: AppNotification = {
              id: r.id,
              kind: r.kind,
              orderId: r.order_id,
              data: r.data ?? {},
              readAt: r.read_at,
              createdAt: r.created_at,
            };
            setItems((list) => (list.some((x) => x.id === n.id) ? list : [n, ...list].slice(0, 15)));
            setUnread((u) => u + 1);
            setLiveTick((k) => k + 1);
          },
        )
        .subscribe();
    });

    return () => {
      stopped = true;
      sub.subscription.unsubscribe();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId]);

  const markRead = useCallback(async (ids?: number[]) => {
    const now = new Date().toISOString();
    setItems((list) => list.map((n) => (!ids || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? now } : n)));
    setUnread((u) => (ids ? Math.max(0, u - ids.length) : 0));
    await markNotificationsRead(ids);
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      items,
      unread,
      liveTick,
      markRead,
      text: (n) => {
        const number = n.data.number ?? "";
        if (n.kind === "new_order") return t("new_order", { number });
        if (n.kind === "order_edited") return t("edited", { number });
        if (n.data.by_client && n.data.status === "cancelled") return t("cancelledByClient", { number });
        const status =
          n.data.status &&
          ["pending", "confirmed", "preparing", "ready", "delivered", "cancelled"].includes(n.data.status)
            ? ts(n.data.status as "pending")
            : "";
        return t("status", { number, status });
      },
      href: (n) =>
        n.orderId == null
          ? staff
            ? "/admin/commandes"
            : "/mes-commandes"
          : staff
            ? `/admin/commandes?onglet=toutes&id=${n.orderId}`
            : `/mes-commandes/${n.orderId}`,
    }),
    [items, unread, liveTick, markRead, t, ts, staff],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
