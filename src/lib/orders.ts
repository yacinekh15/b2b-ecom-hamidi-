import "server-only";

import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import type { Viewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatMoney } from "@/lib/format";
import type { OrderStatus } from "@/components/ui/status-pill";

export const ORDERS_PAGE_SIZE = 20;

/** Status filter tabs on "Mes commandes". */
export const ORDER_TABS = {
  toutes: null,
  attente: ["pending"],
  encours: ["confirmed", "preparing", "ready"],
  livrees: ["delivered"],
} as const satisfies Record<string, readonly OrderStatus[] | null>;
export type OrderTab = keyof typeof ORDER_TABS;

type HistoryRow = { new_status: OrderStatus; changed_at: string; changed_by: string | null };

export type OrderSummary = {
  id: number;
  number: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
  lineCount: number;
  help: string;
};

export type OrderLine = {
  id: number;
  packagingId: number;
  productId: number;
  sku: string | null;
  name: string;
  format: string;
  unit: string;
  unitsPerPack: number;
  qty: number;
  unitPrice: number;
  lineTotal: number;
};

export type OrderHistoryEntry = { status: OrderStatus; at: string; byClient: boolean };

export type OrderDetail = Omit<OrderSummary, "lineCount"> & {
  clientId: string;
  note: string | null;
  deliveryAddress: string | null;
  deliveryDate: string | null;
  lines: OrderLine[];
  history: OrderHistoryEntry[];
};

/** One plain sentence explaining the status to the client. */
async function statusHelp(
  status: OrderStatus,
  history: HistoryRow[],
  clientId: string,
  locale: Locale,
  canEdit: boolean,
): Promise<string> {
  const t = await getTranslations({ locale, namespace: "orders.help" });
  const last = [...history].reverse().find((h) => h.new_status === status);
  switch (status) {
    case "pending":
      return canEdit ? t("pending") : t("pendingNoEdit");
    case "delivered":
      return last ? t("deliveredOn", { date: formatDate(last.changed_at, locale) }) : t("delivered");
    case "cancelled":
      return last?.changed_by === clientId ? t("cancelledByYou") : t("cancelledByUs");
    default:
      return t(status);
  }
}

/** The signed-in client's own orders, newest first, one page at a time. */
export async function getMyOrders(viewer: Viewer, locale: Locale, tab: OrderTab, page: number) {
  const supabase = await createClient();
  const from = (page - 1) * ORDERS_PAGE_SIZE;
  let q = supabase
    .from("orders")
    .select(
      "id, order_number, status, total, created_at, client_id, order_items(count), order_history(new_status, changed_at, changed_by)",
      {
        count: "exact",
      },
    )
    .eq("client_id", viewer.id)
    .order("created_at", { ascending: false })
    .order("changed_at", { referencedTable: "order_history", ascending: true })
    .range(from, from + ORDERS_PAGE_SIZE - 1);
  const statuses = ORDER_TABS[tab];
  if (statuses) q = q.in("status", statuses);
  const { data, count, error } = await q;
  if (error) throw error;

  const canEdit = viewer.permissions.includes("orders.edit_own_pending");
  const orders: OrderSummary[] = await Promise.all(
    (data ?? []).map(async (o) => ({
      id: o.id,
      number: o.order_number ?? "",
      status: o.status as OrderStatus,
      total: Number(o.total),
      createdAt: o.created_at,
      lineCount: (o.order_items as unknown as { count: number }[])[0]?.count ?? 0,
      help: await statusHelp(o.status as OrderStatus, o.order_history as HistoryRow[], o.client_id, locale, canEdit),
    })),
  );
  return { orders, total: count ?? 0 };
}

/** One order with its lines and history. RLS returns only orders the viewer may see. */
export async function getOrderDetail(viewer: Viewer, locale: Locale, id: number): Promise<OrderDetail | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  const { data: o, error } = await supabase
    .from("orders")
    .select(
      `id, order_number, status, total, created_at, client_id, note, delivery_address, delivery_date,
       order_items(id, packaging_id, product_id, pack_label, units_per_pack, qty, unit_price, line_total,
         products(sku, name_fr, name_ar, base_unit_fr, base_unit_ar),
         product_packagings(label_fr, label_ar)),
       order_history(new_status, changed_at, changed_by)`,
    )
    .eq("id", id)
    .order("id", { referencedTable: "order_items", ascending: true })
    .order("changed_at", { referencedTable: "order_history", ascending: true })
    .maybeSingle();
  if (error) throw error;
  if (!o) return null;

  const ar = locale === "ar";
  type ItemRow = {
    id: number;
    packaging_id: number;
    product_id: number;
    pack_label: string | null;
    units_per_pack: number | null;
    qty: number;
    unit_price: number | null;
    line_total: number | null;
    products: {
      sku: string | null;
      name_fr: string;
      name_ar: string | null;
      base_unit_fr: string | null;
      base_unit_ar: string | null;
    } | null;
    product_packagings: { label_fr: string; label_ar: string | null } | null;
  };
  const history = o.order_history as HistoryRow[];
  const canEdit = viewer.permissions.includes("orders.edit_own_pending");
  return {
    id: o.id,
    number: o.order_number ?? "",
    status: o.status as OrderStatus,
    total: Number(o.total),
    createdAt: o.created_at,
    clientId: o.client_id,
    note: o.note,
    deliveryAddress: o.delivery_address,
    deliveryDate: o.delivery_date,
    help: await statusHelp(o.status as OrderStatus, history, o.client_id, locale, canEdit),
    lines: (o.order_items as unknown as ItemRow[]).map((it) => ({
      id: it.id,
      packagingId: it.packaging_id,
      productId: it.product_id,
      sku: it.products?.sku ?? null,
      name: (ar ? it.products?.name_ar : null) || it.products?.name_fr || "",
      format: (ar ? it.product_packagings?.label_ar : null) || it.pack_label || it.product_packagings?.label_fr || "",
      unit: (ar ? it.products?.base_unit_ar : it.products?.base_unit_fr) || it.products?.base_unit_fr || "",
      unitsPerPack: it.units_per_pack ?? 1,
      qty: it.qty,
      unitPrice: Number(it.unit_price ?? 0),
      lineTotal: Number(it.line_total ?? 0),
    })),
    history: history.map((h) => ({ status: h.new_status, at: h.changed_at, byClient: h.changed_by === o.client_id })),
  };
}

/**
 * Turns a database error from the order RPCs into a plain sentence in the
 * user's language. The raw error is logged on the server only.
 */
export async function orderErrorMessage(
  error: { message?: string; code?: string } | null | undefined,
  locale: Locale,
  context: "place" | "edit" | "cancel" = "place",
): Promise<string> {
  const t = await getTranslations({ locale, namespace: "orders.errors" });
  const msg = error?.message ?? "";
  let m: RegExpMatchArray | null;
  if ((m = msg.match(/Montant minimum de commande : ([\d.]+) DA \(votre total : ([\d.]+) DA\)/))) {
    return t("minimum", { min: formatMoney(m[1], locale), total: formatMoney(m[2], locale) });
  }
  if ((m = msg.match(/Rupture de stock : (.+) \((.+)\)\./))) return t("outOfStock", { name: m[1], format: m[2] });
  if (/n'est plus disponible/.test(msg)) return t("unavailable");
  if (/^Aucun prix/.test(msg)) return t("noPrice");
  if (/La commande est vide/.test(msg)) return t("empty");
  if (/au moins un produit/.test(msg)) return t("needOne");
  if (/Commande introuvable/.test(msg)) return t("notFound");
  if (error?.code === "42501" || /row-level security/i.test(msg)) {
    return context === "place" ? t("notAllowed") : t("locked");
  }
  console.error("order error", error);
  return t("generic");
}
