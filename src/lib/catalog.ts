import "server-only";

import { cache } from "react";
import type { Locale } from "@/i18n/config";
import { can, type Viewer } from "@/lib/auth";
import { imageUrl } from "@/lib/images";
import { createClient } from "@/lib/supabase/server";
import type { CatalogCategory, CatalogFormat, CatalogProduct } from "./catalog-types";

export const PAGE_SIZE = 40;
export type CatalogSort = "nom" | "ref" | "populaires";

type Db = Awaited<ReturnType<typeof createClient>>;

const PRODUCT_SELECT = `
  id, sku, name_fr, name_ar, description_fr, description_ar, base_unit_fr, base_unit_ar, category_id,
  categories ( name_fr, name_ar ),
  product_images ( storage_path, position ),
  product_packagings!inner ( id, label_fr, label_ar, units_per_pack, position, is_active, in_stock )
`;

type ProductRow = {
  id: number;
  sku: string | null;
  name_fr: string;
  name_ar: string;
  description_fr: string | null;
  description_ar: string | null;
  base_unit_fr: string;
  base_unit_ar: string;
  category_id: number | null;
  categories: { name_fr: string; name_ar: string } | null;
  product_images: { storage_path: string; position: number }[];
  product_packagings: {
    id: number;
    label_fr: string;
    label_ar: string;
    units_per_pack: number;
    position: number;
    is_active: boolean;
    in_stock: boolean;
  }[];
};

export type PriceMap = Map<number, { price: number; base: number }>;

/**
 * Prices for some formats, only if the viewer may see prices.
 * `pricesFor`: a client's prices, for staff taking a phone order (orders.manage).
 */
export async function getPrices(
  supabase: Db,
  viewer: Viewer | null,
  packagingIds: number[],
  pricesFor?: string,
): Promise<PriceMap> {
  const map: PriceMap = new Map();
  if (packagingIds.length === 0) return map;
  if (pricesFor ? !can(viewer, "orders.manage") : !can(viewer, "prices.view")) return map;
  const { data, error } = pricesFor
    ? await supabase.rpc("client_prices_for", { p_client: pricesFor }).in("packaging_id", packagingIds)
    : await supabase.rpc("my_prices").in("packaging_id", packagingIds);
  if (error) throw error;
  for (const p of data ?? []) map.set(p.packaging_id, { price: Number(p.price), base: Number(p.base_price) });
  return map;
}

function sortedImages(row: ProductRow) {
  return [...row.product_images].sort((a, b) => a.position - b.position).map((i) => i.storage_path);
}

function toProduct(row: ProductRow, locale: Locale, prices: PriceMap): CatalogProduct {
  const ar = locale === "ar";
  const formats: CatalogFormat[] = row.product_packagings
    .filter((k) => k.is_active)
    .sort((a, b) => a.position - b.position || a.units_per_pack - b.units_per_pack || a.id - b.id)
    .map((k) => {
      const pr = prices.get(k.id);
      return {
        id: k.id,
        label: ar ? k.label_ar || k.label_fr : k.label_fr,
        units: k.units_per_pack,
        inStock: k.in_stock,
        price: pr ? pr.price : null,
        basePrice: pr && pr.base !== pr.price ? pr.base : null,
      };
    });
  return {
    id: row.id,
    sku: row.sku,
    name: ar ? row.name_ar || row.name_fr : row.name_fr,
    altName: ar ? row.name_fr : row.name_ar,
    description: (ar ? row.description_ar || row.description_fr : row.description_fr) ?? null,
    categoryId: row.category_id,
    categoryName: row.categories ? (ar ? row.categories.name_ar : row.categories.name_fr) : null,
    unit: ar ? row.base_unit_ar : row.base_unit_fr,
    images: sortedImages(row).map((p) => imageUrl(p, "large")),
    thumbs: sortedImages(row).map((p) => imageUrl(p, "thumb")),
    formats,
  };
}

async function hydrate(supabase: Db, viewer: Viewer | null, rows: ProductRow[], locale: Locale, pricesFor?: string) {
  const ids = rows.flatMap((r) => r.product_packagings.filter((k) => k.is_active).map((k) => k.id));
  const prices = await getPrices(supabase, viewer, ids, pricesFor);
  return rows.map((r) => toProduct(r, locale, prices));
}

export const getCategories = cache(async (locale: Locale): Promise<CatalogCategory[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("categories")
    .select("id, name_fr, name_ar, parent_id, position")
    .eq("is_active", true)
    .order("position")
    .order("name_fr");
  return (data ?? []).map((c) => ({
    id: c.id,
    name: locale === "ar" ? c.name_ar || c.name_fr : c.name_fr,
    parentId: c.parent_id,
  }));
});

/** Products this client already ordered, most ordered first (units). */
export async function getOrderedProductIds(supabase: Db, clientId: string): Promise<number[]> {
  const { data } = await supabase
    .from("order_items")
    .select("product_id, qty, units_per_pack, orders!inner(client_id, status)")
    .eq("orders.client_id", clientId)
    .neq("orders.status", "cancelled")
    .limit(5000);
  const score = new Map<number, number>();
  for (const it of data ?? []) {
    score.set(it.product_id, (score.get(it.product_id) ?? 0) + it.qty * it.units_per_pack);
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export type CatalogQuery = {
  categoryId: number | null;
  mine: boolean;
  q: string;
  sort: CatalogSort;
  page: number;
  /** staff phone order: show this client's prices and "Déjà commandés" */
  pricesFor?: string;
};

export async function getCatalogPage(viewer: Viewer | null, locale: Locale, query: CatalogQuery) {
  const supabase = await createClient();
  const categories = await getCategories(locale);
  const catIds =
    query.categoryId == null
      ? null
      : [query.categoryId, ...categories.filter((c) => c.parentId === query.categoryId).map((c) => c.id)];

  const base = () => {
    let b = supabase
      .from("products")
      .select(PRODUCT_SELECT, { count: "exact" })
      .eq("is_active", true)
      .eq("product_packagings.is_active", true);
    if (catIds) b = b.in("category_id", catIds);
    return b;
  };

  // Ordered id list when the order is not a plain column (search score, popularity)
  let ids: number[] | null = null;
  if (query.q.trim().length >= 2) {
    const { data, error } = await supabase.rpc("search_products", { p_query: query.q, p_limit: 100 });
    if (error) throw error;
    ids = (data ?? []).map((r) => r.product_id);
  }
  const ordered =
    viewer && (query.mine || query.sort === "populaires")
      ? await getOrderedProductIds(supabase, query.pricesFor ?? viewer.id)
      : null;
  if (query.mine) ids = ids ? ids.filter((id) => ordered!.includes(id)) : ordered!;
  if (ids && query.sort === "populaires" && ordered) {
    const rank = new Map(ordered.map((id, i) => [id, i]));
    ids = [...ids].sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
  }

  const from = (query.page - 1) * PAGE_SIZE;

  if (ids) {
    // Keep only ids that pass the filters (active, category, has formats)
    if (ids.length === 0) return { products: [], total: 0, categories };
    let lq = supabase
      .from("products")
      .select("id, product_packagings!inner(id)")
      .in("id", ids)
      .eq("is_active", true)
      .eq("product_packagings.is_active", true)
      .limit(ids.length);
    if (catIds) lq = lq.in("category_id", catIds);
    const { data: light, error } = await lq;
    if (error) throw error;
    const allowed = new Set((light ?? []).map((r) => r.id));
    const filtered = ids.filter((id) => allowed.has(id));
    const pageIds = filtered.slice(from, from + PAGE_SIZE);
    if (pageIds.length === 0) return { products: [], total: filtered.length, categories };
    const { data: rows, error: e2 } = await supabase
      .from("products")
      .select(PRODUCT_SELECT)
      .in("id", pageIds)
      .eq("product_packagings.is_active", true);
    if (e2) throw e2;
    const byId = new Map((rows as unknown as ProductRow[]).map((r) => [r.id, r]));
    const sorted = pageIds.map((id) => byId.get(id)).filter((r): r is ProductRow => !!r);
    if (query.sort === "ref") sorted.sort((a, b) => (a.sku ?? "").localeCompare(b.sku ?? ""));
    return {
      products: await hydrate(supabase, viewer, sorted, locale, query.pricesFor),
      total: filtered.length,
      categories,
    };
  }

  const nameCol = locale === "ar" ? "name_ar" : "name_fr";
  let q = base();
  q = query.sort === "ref" ? q.order("sku", { ascending: true }) : q.order(nameCol, { ascending: true });
  const { data, error, count } = await q.order("id").range(from, from + PAGE_SIZE - 1);
  if (error) throw error;
  return {
    products: await hydrate(supabase, viewer, (data ?? []) as unknown as ProductRow[], locale, query.pricesFor),
    total: count ?? 0,
    categories,
  };
}

export async function getProduct(viewer: Viewer | null, locale: Locale, id: number) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("id", id)
    .eq("is_active", true)
    .eq("product_packagings.is_active", true)
    .maybeSingle();
  if (!data) return null;
  const [product] = await hydrate(supabase, viewer, [data as unknown as ProductRow], locale);
  return product;
}

/** Products by id (search suggestions, cart), in the given order. */
export async function getProductsByIds(viewer: Viewer | null, locale: Locale, ids: number[]) {
  if (ids.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .in("id", ids)
    .eq("is_active", true)
    .eq("product_packagings.is_active", true);
  if (error) throw error;
  const byId = new Map((data as unknown as ProductRow[]).map((r) => [r.id, r]));
  const rows = ids.map((id) => byId.get(id)).filter((r): r is ProductRow => !!r);
  return hydrate(supabase, viewer, rows, locale);
}

export const LANDING_PRODUCTS = 12;

/**
 * Products shown on the landing page: the newest ones, those with a photo
 * first. Never with prices (the landing page is for visitors).
 */
export async function getLandingProducts(locale: Locale) {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("products")
    .select(PRODUCT_SELECT, { count: "exact" })
    .eq("is_active", true)
    .eq("product_packagings.is_active", true)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(LANDING_PRODUCTS * 3);
  if (error) throw error;
  const rows = (data ?? []) as unknown as ProductRow[];
  const picked = [
    ...rows.filter((r) => r.product_images.length > 0),
    ...rows.filter((r) => !r.product_images.length),
  ].slice(0, LANDING_PRODUCTS);
  return { products: picked.map((r) => toProduct(r, locale, new Map())), total: count ?? 0 };
}
