import "server-only";

import type { Locale } from "@/i18n/config";
import { can, type Viewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/*
 * Clients and employees (users.view). Reads use the user's session: RLS on
 * profiles allows users.view / orders.manage, client_prices needs
 * prices.clients, last orders need orders.manage.
 */

export const USERS_PAGE_SIZE = 30;
export type UserTab = "clients" | "employes";
export type StatusFilter = "" | "actifs" | "inactifs";

export type UserRow = {
  id: string;
  username: string;
  name: string;
  contact: string | null;
  phone: string | null;
  discount: number;
  isActive: boolean;
  lastOrder: string | null;
};

/** Text for a PostgREST "or" filter: no characters that would break the filter. */
function orValue(q: string) {
  const safe = q
    .replace(/[,()"\\]/g, " ")
    .trim()
    .replace(/[%_]/g, (c) => `\\${c}`);
  return `"%${safe}%"`;
}

export async function userCounts(viewer: Viewer) {
  const supabase = await createClient();
  const [c, w] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "client"),
    viewer.isSuperAdmin
      ? supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "worker")
      : Promise.resolve({ count: 0 }),
  ]);
  return { clients: c.count ?? 0, employes: w.count ?? 0 };
}

export async function listUsers(viewer: Viewer, f: { tab: UserTab; q: string; status: StatusFilter; page: number }) {
  const supabase = await createClient();
  const from = (f.page - 1) * USERS_PAGE_SIZE;
  let query = supabase
    .from("profiles")
    .select("id, username, full_name, company_name, phone, discount_percent, is_active", { count: "exact" })
    .eq("role", f.tab === "clients" ? "client" : "worker")
    .order("is_active", { ascending: false })
    .order(f.tab === "clients" ? "company_name" : "full_name", { nullsFirst: false })
    .order("username")
    .range(from, from + USERS_PAGE_SIZE - 1);
  const q = f.q.trim();
  if (q) {
    const v = orValue(q);
    query = query.or(`username.ilike.${v},company_name.ilike.${v},full_name.ilike.${v},phone.ilike.${v}`);
  }
  if (f.status === "actifs") query = query.eq("is_active", true);
  if (f.status === "inactifs") query = query.eq("is_active", false);
  const { data, count, error } = await query;
  if (error) throw error;

  // Last order per client (staff with orders.manage only, through RLS)
  const last = new Map<string, string>();
  const ids = (data ?? []).map((p) => p.id);
  if (f.tab === "clients" && ids.length && can(viewer, "orders.manage")) {
    const { data: orders } = await supabase
      .from("orders")
      .select("client_id, created_at")
      .in("client_id", ids)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(2000);
    for (const o of orders ?? []) if (!last.has(o.client_id)) last.set(o.client_id, o.created_at);
  }

  const rows: UserRow[] = (data ?? []).map((p) => ({
    id: p.id,
    username: p.username,
    name: (f.tab === "clients" ? p.company_name : p.full_name) || p.full_name || p.company_name || p.username,
    contact: f.tab === "clients" ? p.full_name : null,
    phone: p.phone,
    discount: Number(p.discount_percent),
    isActive: p.is_active,
    lastOrder: last.get(p.id) ?? null,
  }));
  return { rows, total: count ?? 0 };
}

export type SpecialPrice = {
  packagingId: number;
  product: string;
  sku: string | null;
  format: string;
  base: number | null;
  price: number;
};
export type SpecialPriceChange = {
  id: number;
  at: string;
  label: string;
  oldPrice: number | null;
  newPrice: number | null;
  by: string | null;
};
export type UserDetail = {
  id: string;
  username: string;
  role: "client" | "worker" | "super_admin";
  fullName: string;
  companyName: string;
  phone: string;
  address: string;
  discount: number;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  prices: SpecialPrice[] | null;
  priceHistory: SpecialPriceChange[] | null;
};

export async function getUserDetail(viewer: Viewer, locale: Locale, id: string): Promise<UserDetail | null> {
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("profiles")
    .select(
      "id, username, role, full_name, company_name, phone, address, discount_percent, is_active, must_change_password, created_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (!p) return null;
  if (p.role === "super_admin") return null;
  if (p.role === "worker" && !viewer.isSuperAdmin) return null;

  let prices: SpecialPrice[] | null = null;
  let priceHistory: SpecialPriceChange[] | null = null;
  if (p.role === "client" && can(viewer, "prices.clients")) {
    const [{ data: cp }, { data: hist }] = await Promise.all([
      supabase
        .from("client_prices")
        .select(
          `packaging_id, price,
           product_packagings ( label_fr, label_ar, packaging_prices ( wholesale_price ),
                                products ( name_fr, name_ar, sku ) )`,
        )
        .eq("client_id", id),
      supabase
        .from("price_history")
        .select(
          "id, changed_at, old_price, new_price, changed_by, product_packagings ( label_fr, label_ar, products ( name_fr, name_ar ) )",
        )
        .eq("client_id", id)
        .order("changed_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(20),
    ]);
    const ar = locale === "ar";
    prices = (cp ?? [])
      .map((r) => {
        const k = r.product_packagings;
        return {
          packagingId: r.packaging_id,
          product: k?.products ? (ar ? k.products.name_ar : k.products.name_fr) : "",
          sku: k?.products?.sku ?? null,
          format: k ? (ar ? k.label_ar : k.label_fr) : "",
          base: k?.packaging_prices ? Number(k.packaging_prices.wholesale_price) : null,
          price: Number(r.price),
        };
      })
      .sort((a, b) => a.product.localeCompare(b.product) || a.format.localeCompare(b.format));

    const byIds = [...new Set((hist ?? []).map((h) => h.changed_by).filter((v): v is string => !!v))];
    const { data: names } = byIds.length
      ? await supabase.from("profiles").select("id, username").in("id", byIds)
      : { data: [] };
    const name = new Map((names ?? []).map((n) => [n.id, n.username]));
    priceHistory = (hist ?? []).map((h) => {
      const k = h.product_packagings;
      return {
        id: h.id,
        at: h.changed_at,
        label: k
          ? `${k.products ? (ar ? k.products.name_ar : k.products.name_fr) : ""} · ${ar ? k.label_ar : k.label_fr}`
          : "",
        oldPrice: h.old_price == null ? null : Number(h.old_price),
        newPrice: h.new_price == null ? null : Number(h.new_price),
        by: h.changed_by ? (name.get(h.changed_by) ?? null) : null,
      };
    });
  }

  return {
    id: p.id,
    username: p.username,
    role: p.role,
    fullName: p.full_name ?? "",
    companyName: p.company_name ?? "",
    phone: p.phone ?? "",
    address: p.address ?? "",
    discount: Number(p.discount_percent),
    isActive: p.is_active,
    mustChangePassword: p.must_change_password,
    createdAt: p.created_at,
    prices,
    priceHistory,
  };
}
