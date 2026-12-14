import "server-only";

import type { Viewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type AppNotification = {
  id: number;
  kind: "new_order" | "order_status" | "order_edited";
  orderId: number | null;
  data: { number?: string; status?: string; by_client?: boolean };
  readAt: string | null;
  createdAt: string;
};

export const NOTIFICATIONS_SHOWN = 15;

/** Latest notifications of the signed-in user and the number of unread ones (RLS: own rows only). */
export async function getNotifications(viewer: Viewer) {
  const supabase = await createClient();
  const [{ data }, { count }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, kind, order_id, data, read_at, created_at")
      .eq("user_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(NOTIFICATIONS_SHOWN),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", viewer.id)
      .is("read_at", null),
  ]);
  const items: AppNotification[] = (data ?? []).map((n) => ({
    id: n.id,
    kind: n.kind as AppNotification["kind"],
    orderId: n.order_id,
    data: (n.data ?? {}) as AppNotification["data"],
    readAt: n.read_at,
    createdAt: n.created_at,
  }));
  return { items, unread: count ?? 0 };
}
