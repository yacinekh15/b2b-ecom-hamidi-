"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { checkPermission, getViewer } from "@/lib/auth";
import { CANCELLABLE, EDITABLE, NEXT_STATUS } from "@/lib/admin-orders";
import { getProductsByIds } from "@/lib/catalog";
import type { CatalogProduct } from "@/lib/catalog-types";
import { deliveryDayOptions } from "@/lib/delivery";
import { orderErrorMessage } from "@/lib/orders";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/components/ui/status-pill";

/*
 * Staff order actions. Each one re-checks orders.manage on the server; RLS
 * ("manager updates orders") and the order RPCs enforce the rest.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function guard(): Promise<{ ok: true; loc: Locale } | { ok: false; error: string }> {
  const loc = (await getLocale()) as Locale;
  const auth = await checkPermission("orders.manage");
  if (!auth.ok) {
    const t = await getTranslations({ locale: loc, namespace: "orders.errors" });
    return { ok: false, error: auth.error === "auth" ? t("session") : t("notAllowed") };
  }
  return { ok: true, loc };
}

async function changed(loc: Locale) {
  return (await getTranslations({ locale: loc, namespace: "adminOrders.errors" }))("changed");
}

/** Moves an order one step forward. `from` must still be its status (no double click / race). */
export async function advanceOrder(orderId: number, from: OrderStatus): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  const to = NEXT_STATUS[from];
  if (!to || !Number.isSafeInteger(orderId)) return { ok: false, error: await changed(g.loc) };
  const db = await createClient();
  const { data, error } = await db
    .from("orders")
    .update({ status: to })
    .eq("id", orderId)
    .eq("status", from)
    .select("id");
  if (error) return { ok: false, error: await orderErrorMessage(error, g.loc, "edit") };
  if (!data?.length) return { ok: false, error: await changed(g.loc) };
  revalidatePath("/admin/commandes");
  return { ok: true };
}

export async function cancelOrderStaff(orderId: number): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  const db = await createClient();
  const { data, error } = await db
    .from("orders")
    .update({ status: "cancelled" })
    .eq("id", orderId)
    .in("status", CANCELLABLE)
    .select("id");
  if (error) return { ok: false, error: await orderErrorMessage(error, g.loc, "cancel") };
  if (!data?.length) return { ok: false, error: await changed(g.loc) };
  revalidatePath("/admin/commandes");
  return { ok: true };
}

const itemsSchema = z
  .array(z.object({ packagingId: z.number().int().positive(), qty: z.number().int().min(1).max(9999) }))
  .min(1)
  .max(200);

/** "Modifier les produits": replaces all lines (priced again by the database). */
export async function replaceItemsStaff(
  orderId: number,
  items: { packagingId: number; qty: number }[],
): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  const parsed = itemsSchema.safeParse(items);
  const t = await getTranslations({ locale: g.loc, namespace: "orders.errors" });
  if (!parsed.success || !Number.isSafeInteger(orderId)) return { ok: false, error: t("invalid") };
  const db = await createClient();
  const { data: o } = await db.from("orders").select("status").eq("id", orderId).maybeSingle();
  if (!o) return { ok: false, error: t("notFound") };
  if (!EDITABLE.includes(o.status as OrderStatus)) return { ok: false, error: await changed(g.loc) };
  const { error } = await db.rpc("replace_order_items", {
    p_order: orderId,
    p_items: parsed.data.map((i) => ({ packaging_id: i.packagingId, qty: i.qty })),
  });
  if (error) return { ok: false, error: await orderErrorMessage(error, g.loc, "edit") };
  revalidatePath("/admin/commandes");
  return { ok: true };
}

/** Formats of one product, for adding a line ("Ajouter un produit"). */
export async function productForStaff(productId: number): Promise<CatalogProduct | null> {
  const g = await guard();
  if (!g.ok || !Number.isSafeInteger(productId)) return null;
  const [p] = await getProductsByIds(await getViewer(), g.loc, [productId]);
  return p ?? null;
}

export type ClientChoice = { id: string; name: string; username: string; phone: string | null; address: string | null };

/** Client picker for phone orders (active clients only). */
export async function searchClients(query: string): Promise<ClientChoice[]> {
  const g = await guard();
  if (!g.ok) return [];
  const s = String(query ?? "")
    .replace(/[%_,()*]/g, " ")
    .trim()
    .slice(0, 60);
  const db = await createClient();
  let q = db
    .from("profiles")
    .select("id, company_name, full_name, username, phone, address")
    .eq("role", "client")
    .eq("is_active", true)
    .order("company_name", { ascending: true })
    .limit(8);
  if (s) q = q.or(`company_name.ilike.%${s}%,username.ilike.%${s}%,full_name.ilike.%${s}%,phone.ilike.%${s}%`);
  const { data } = await q;
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.company_name || p.full_name || p.username,
    username: p.username,
    phone: p.phone,
    address: p.address,
  }));
}

const detailsSchema = z.object({
  note: z.string().trim().max(1000).optional().default(""),
  address: z.string().trim().max(500).optional().default(""),
  date: z.string().optional().default(""),
});

/** Phone order: place_order on behalf of a client (staff may go below the minimum). */
export async function placeOrderForClient(
  clientId: string,
  input: { items: { packagingId: number; qty: number }[]; note?: string; address?: string; date?: string },
): Promise<Result<{ id: number; number: string }>> {
  const g = await guard();
  if (!g.ok) return g;
  const t = await getTranslations({ locale: g.loc, namespace: "orders.errors" });
  const items = itemsSchema.safeParse(input.items);
  const details = detailsSchema.safeParse(input);
  if (!z.string().uuid().safeParse(clientId).success || !items.success || !details.success) {
    return { ok: false, error: t("invalid") };
  }
  const date = details.data.date;
  if (date && !deliveryDayOptions().some((d) => d.value === date)) return { ok: false, error: t("invalid") };

  const db = await createClient();
  const { data: client } = await db
    .from("profiles")
    .select("id")
    .eq("id", clientId)
    .eq("role", "client")
    .eq("is_active", true)
    .maybeSingle();
  if (!client) return { ok: false, error: t("notFound") };

  const { data: id, error } = await db.rpc("place_order", {
    p_items: items.data.map((i) => ({ packaging_id: i.packagingId, qty: i.qty })),
    p_note: details.data.note || undefined,
    p_delivery_address: details.data.address || undefined,
    p_delivery_date: date || undefined,
    p_client: clientId,
  });
  if (error || !id) return { ok: false, error: await orderErrorMessage(error, g.loc, "place") };
  const { data: o } = await db.from("orders").select("order_number").eq("id", id).single();
  revalidatePath("/admin/commandes");
  return { ok: true, id, number: o?.order_number ?? "" };
}
