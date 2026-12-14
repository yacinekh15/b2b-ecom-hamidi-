"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { checkPermission, getViewer } from "@/lib/auth";
import { getPrices, getProductsByIds } from "@/lib/catalog";
import type { CatalogProduct } from "@/lib/catalog-types";
import { deliveryDayOptions } from "@/lib/delivery";
import { orderErrorMessage } from "@/lib/orders";
import { createClient } from "@/lib/supabase/server";

/*
 * Order server actions. Each one re-checks the session and permission, and
 * goes through the database RPCs (place_order, replace_order_items,
 * reorder_items) that hold the price, stock and minimum-order rules.
 * Only format ids and quantities are sent: never a price.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const itemsSchema = z
  .array(z.object({ packagingId: z.number().int().positive(), qty: z.number().int().min(1).max(9999) }))
  .min(1)
  .max(200);

const detailsSchema = z.object({
  note: z.string().trim().max(1000).optional().default(""),
  address: z.string().trim().max(500).optional().default(""),
  /** "" = as soon as possible; otherwise one of the offered days */
  date: z.string().optional().default(""),
});

async function locale() {
  return (await getLocale()) as Locale;
}

async function authError(error: "auth" | "forbidden", loc: Locale) {
  const t = await getTranslations({ locale: loc, namespace: "orders.errors" });
  return error === "auth" ? t("session") : t("notAllowed");
}

function validDate(date: string) {
  if (!date) return null;
  return deliveryDayOptions().some((d) => d.value === date) ? date : undefined;
}

/** Product data for the lines of "Ma commande" (prices only with prices.view). */
export async function getCartProducts(productIds: number[]): Promise<CatalogProduct[]> {
  const viewer = await getViewer();
  if (!viewer || !viewer.isActive || viewer.mustChangePassword) return [];
  const ids = [...new Set(productIds.filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 200);
  return getProductsByIds(viewer, await locale(), ids);
}

export async function placeOrder(input: {
  items: { packagingId: number; qty: number }[];
  note?: string;
  address?: string;
  date?: string;
}): Promise<Result<{ number: string }>> {
  const loc = await locale();
  const auth = await checkPermission("orders.create");
  if (!auth.ok) return { ok: false, error: await authError(auth.error, loc) };

  const t = await getTranslations({ locale: loc, namespace: "orders.errors" });
  const items = itemsSchema.safeParse(input.items);
  const details = detailsSchema.safeParse(input);
  if (!items.success || !details.success) return { ok: false, error: t("invalid") };
  const date = validDate(details.data.date);
  if (date === undefined) return { ok: false, error: t("invalid") };

  const supabase = await createClient();
  const { data: orderId, error } = await supabase.rpc("place_order", {
    p_items: items.data.map((i) => ({ packaging_id: i.packagingId, qty: i.qty })),
    p_note: details.data.note || undefined,
    p_delivery_address: details.data.address || undefined,
    p_delivery_date: date ?? undefined,
  });
  if (error || !orderId) return { ok: false, error: await orderErrorMessage(error, loc, "place") };

  const { data: order } = await supabase.from("orders").select("order_number").eq("id", orderId).single();
  revalidatePath("/mes-commandes");
  return { ok: true, number: order?.order_number ?? "" };
}

/** Lines and details of one of my pending orders, to edit it in "Ma commande". */
export async function loadOrderForEdit(orderId: number): Promise<
  Result<{
    order: { orderId: number; number: string; note: string; address: string; date: string };
    lines: { packagingId: number; productId: number; qty: number }[];
  }>
> {
  const loc = await locale();
  const auth = await checkPermission("orders.edit_own_pending");
  if (!auth.ok) return { ok: false, error: await authError(auth.error, loc) };
  const t = await getTranslations({ locale: loc, namespace: "orders.errors" });

  const supabase = await createClient();
  const { data: o } = await supabase
    .from("orders")
    .select(
      "id, order_number, status, note, delivery_address, delivery_date, order_items(packaging_id, product_id, qty)",
    )
    .eq("id", orderId)
    .eq("client_id", auth.viewer.id)
    .maybeSingle();
  if (!o) return { ok: false, error: t("notFound") };
  if (o.status !== "pending") return { ok: false, error: t("locked") };
  return {
    ok: true,
    order: {
      orderId: o.id,
      number: o.order_number ?? "",
      note: o.note ?? "",
      address: o.delivery_address ?? "",
      date: o.delivery_date ?? "",
    },
    lines: o.order_items.map((i) => ({ packagingId: i.packaging_id, productId: i.product_id, qty: i.qty })),
  };
}

/** Saves an edited pending order: lines through replace_order_items, then the delivery details. */
export async function saveOrderEdit(
  orderId: number,
  input: { items: { packagingId: number; qty: number }[]; note?: string; address?: string; date?: string },
): Promise<Result<{ number: string }>> {
  const loc = await locale();
  const auth = await checkPermission("orders.edit_own_pending");
  if (!auth.ok) return { ok: false, error: await authError(auth.error, loc) };
  const t = await getTranslations({ locale: loc, namespace: "orders.errors" });

  const items = itemsSchema.safeParse(input.items);
  const details = detailsSchema.safeParse(input);
  if (!Number.isSafeInteger(orderId) || !items.success || !details.success) return { ok: false, error: t("invalid") };
  const db = await createClient();
  const { data: o } = await db
    .from("orders")
    .select("id, order_number, status, delivery_date")
    .eq("id", orderId)
    .eq("client_id", auth.viewer.id)
    .maybeSingle();
  if (!o) return { ok: false, error: t("notFound") };
  if (o.status !== "pending") return { ok: false, error: t("locked") };
  // one of the offered days, or the day already saved on the order
  const date = details.data.date === (o.delivery_date ?? "") ? o.delivery_date : validDate(details.data.date);
  if (date === undefined) return { ok: false, error: t("invalid") };

  const { error } = await db.rpc("replace_order_items", {
    p_order: orderId,
    p_items: items.data.map((i) => ({ packaging_id: i.packagingId, qty: i.qty })),
  });
  if (error) return { ok: false, error: await orderErrorMessage(error, loc, "edit") };

  const { data: updated, error: upErr } = await db
    .from("orders")
    .update({
      note: details.data.note || null,
      delivery_address: details.data.address || null,
      delivery_date: date ?? null,
    })
    .eq("id", orderId)
    .select("id");
  if (upErr || !updated?.length) return { ok: false, error: await orderErrorMessage(upErr, loc, "edit") };

  revalidatePath("/mes-commandes");
  return { ok: true, number: o.order_number ?? "" };
}

/** Client cancels one of their pending orders. */
export async function cancelMyOrder(orderId: number): Promise<Result> {
  const loc = await locale();
  const auth = await checkPermission("orders.edit_own_pending");
  if (!auth.ok) return { ok: false, error: await authError(auth.error, loc) };
  const db = await createClient();
  // RLS only lets the client update their own order while it is pending
  const { data, error } = await db
    .from("orders")
    .update({ status: "cancelled" })
    .eq("id", orderId)
    .eq("client_id", auth.viewer.id)
    .eq("status", "pending")
    .select("id");
  if (error || !data?.length) {
    const t = await getTranslations({ locale: loc, namespace: "orders.errors" });
    return { ok: false, error: error ? await orderErrorMessage(error, loc, "cancel") : t("locked") };
  }
  revalidatePath("/mes-commandes");
  return { ok: true };
}

export type ReorderResult = Result<{
  available: { productId: number; packagingId: number; qty: number; price: number | null }[];
  unavailable: { name: string; format: string; reason: "out" | "gone" }[];
}>;

/** "Commander à nouveau": what can go back into the quick-order list. */
export async function reorder(orderId: number): Promise<ReorderResult> {
  const loc = await locale();
  const auth = await checkPermission("orders.create");
  if (!auth.ok) return { ok: false, error: await authError(auth.error, loc) };
  const t = await getTranslations({ locale: loc, namespace: "orders.errors" });

  const db = await createClient();
  const { data: rows, error } = await db.rpc("reorder_items", { p_order: orderId });
  if (error) return { ok: false, error: await orderErrorMessage(error, loc) };
  if (!rows?.length) return { ok: false, error: t("notFound") };

  const ids = rows.map((r) => r.packaging_id);
  const { data: packs } = await db
    .from("product_packagings")
    .select("id, product_id, label_fr, label_ar, products(name_fr, name_ar)")
    .in("id", ids);
  const byId = new Map((packs ?? []).map((p) => [p.id, p]));
  const prices = await getPrices(db, auth.viewer, ids);
  const ar = loc === "ar";

  const available: { productId: number; packagingId: number; qty: number; price: number | null }[] = [];
  const unavailable: { name: string; format: string; reason: "out" | "gone" }[] = [];
  for (const r of rows) {
    const p = byId.get(r.packaging_id);
    if (r.available && p) {
      available.push({
        productId: p.product_id,
        packagingId: r.packaging_id,
        qty: r.qty,
        price: prices.get(r.packaging_id)?.price ?? null,
      });
    } else {
      const prod = p?.products as { name_fr: string; name_ar: string | null } | null | undefined;
      unavailable.push({
        name: (ar ? prod?.name_ar : null) || prod?.name_fr || "",
        format: (ar ? p?.label_ar : null) || p?.label_fr || "",
        reason: r.reason === "Rupture de stock" ? "out" : "gone",
      });
    }
  }
  return { ok: true, available, unavailable };
}
