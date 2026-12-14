import "server-only";

import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import type { Viewer } from "@/lib/auth";
import { algiersToday } from "@/lib/delivery";
import { formatDate } from "@/lib/format";
import { getOrderDetail, type OrderDetail } from "@/lib/orders";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/components/ui/status-pill";

export const ADMIN_ORDERS_PAGE_SIZE = 30;

export const ADMIN_TABS = {
  nouvelles: ["pending"],
  encours: ["confirmed", "preparing"],
  pretes: ["ready"],
  livrees: ["delivered"],
  toutes: null,
} as const satisfies Record<string, readonly OrderStatus[] | null>;
export type AdminTab = keyof typeof ADMIN_TABS;

/** The next step of the status flow, or null at the end. */
export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "confirmed",
  confirmed: "preparing",
  preparing: "ready",
  ready: "delivered",
};
export const CANCELLABLE: OrderStatus[] = ["pending", "confirmed"];
export const EDITABLE: OrderStatus[] = ["pending", "confirmed", "preparing", "ready"];

export type AdminOrderRow = {
  id: number;
  number: string;
  status: OrderStatus;
  client: string;
  when: string;
  total: number;
};

export type AdminOrderDetail = OrderDetail & {
  client: { name: string; username: string; phone: string | null };
  historyNames: (string | null)[];
};

/** "aujourd'hui à 10:05", "hier à 18:40", "le 09/12 à 10:05" (Algiers time). */
export async function receivedWhen(iso: string, locale: Locale) {
  const t = await getTranslations({ locale, namespace: "adminOrders" });
  const time = formatDate(iso, locale, { hour: "2-digit", minute: "2-digit" });
  const day = algiersToday(new Date(iso));
  const today = algiersToday();
  const yesterday = algiersToday(new Date(Date.now() - 86_400_000));
  if (day === today) return t("today", { time });
  if (day === yesterday) return t("yesterday", { time });
  return t("onDay", { date: formatDate(iso, locale, { day: "2-digit", month: "2-digit" }), time });
}

function clientName(p: { company_name: string | null; full_name: string | null; username: string } | null) {
  return p?.company_name || p?.full_name || p?.username || "—";
}

/** Order ids matching the search box: "CMD-000012", "12", or a client name / username / phone. */
async function searchFilter(q: string): Promise<{ ids?: number[]; clients?: string[] } | null> {
  const s = q.trim().slice(0, 60);
  if (!s) return null;
  const supabase = await createClient();
  const m = s.match(/^(?:cmd-?)?0*(\d{1,12})$/i);
  const clean = s.replace(/[%_,()]/g, " ").trim();
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "client")
    .or(`company_name.ilike.%${clean}%,username.ilike.%${clean}%,full_name.ilike.%${clean}%,phone.ilike.%${clean}%`)
    .limit(200);
  return { ids: m ? [Number(m[1])] : undefined, clients: (data ?? []).map((p) => p.id) };
}

export async function listAdminOrders(locale: Locale, tab: AdminTab, q: string, page: number) {
  const supabase = await createClient();
  const from = (page - 1) * ADMIN_ORDERS_PAGE_SIZE;
  const filter = await searchFilter(q);

  let query = supabase
    .from("orders")
    .select("id, order_number, status, total, created_at, client_id", { count: "exact" })
    .order("created_at", { ascending: tab === "nouvelles" })
    .range(from, from + ADMIN_ORDERS_PAGE_SIZE - 1);
  const statuses = ADMIN_TABS[tab];
  if (statuses) query = query.in("status", [...statuses]);
  if (filter) {
    const parts: string[] = [];
    if (filter.ids?.length) parts.push(`id.in.(${filter.ids.join(",")})`);
    if (filter.clients?.length) parts.push(`client_id.in.(${filter.clients.join(",")})`);
    if (!parts.length) return { rows: [], total: 0 };
    query = query.or(parts.join(","));
  }
  const { data, count, error } = await query;
  if (error) throw error;

  const clientIds = [...new Set((data ?? []).map((o) => o.client_id))];
  const { data: profiles } = clientIds.length
    ? await supabase.from("profiles").select("id, company_name, full_name, username").in("id", clientIds)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  const rows: AdminOrderRow[] = await Promise.all(
    (data ?? []).map(async (o) => ({
      id: o.id,
      number: o.order_number ?? "",
      status: o.status as OrderStatus,
      client: clientName(byId.get(o.client_id) ?? null),
      when: await receivedWhen(o.created_at, locale),
      total: Number(o.total),
    })),
  );
  return { rows, total: count ?? 0 };
}

/** Number of orders per tab (badges). */
export async function tabCounts(): Promise<Record<AdminTab, number>> {
  const supabase = await createClient();
  const entries = await Promise.all(
    (Object.keys(ADMIN_TABS) as AdminTab[]).map(async (k) => {
      const statuses = ADMIN_TABS[k];
      let q = supabase.from("orders").select("id", { count: "exact", head: true });
      if (statuses) q = q.in("status", [...statuses]);
      const { count } = await q;
      return [k, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<AdminTab, number>;
}

export async function pendingOrderCount() {
  const supabase = await createClient();
  const { count } = await supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending");
  return count ?? 0;
}

export async function getAdminOrder(viewer: Viewer, locale: Locale, id: number): Promise<AdminOrderDetail | null> {
  const order = await getOrderDetail(viewer, locale, id);
  if (!order) return null;
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("order_history")
    .select("changed_by")
    .eq("order_id", id)
    .order("changed_at", { ascending: true });
  const ids = [...new Set([order.clientId, ...(o ?? []).map((h) => h.changed_by).filter((x): x is string => !!x)])];
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, company_name, full_name, username, phone")
    .in("id", ids);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const c = byId.get(order.clientId) ?? null;
  return {
    ...order,
    client: { name: clientName(c), username: c?.username ?? "", phone: c?.phone ?? null },
    historyNames: (o ?? []).map((h) => (h.changed_by ? (byId.get(h.changed_by)?.username ?? null) : null)),
  };
}
