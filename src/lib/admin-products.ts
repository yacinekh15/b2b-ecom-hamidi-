import "server-only";

import type { Locale } from "@/i18n/config";
import { imageUrl } from "@/lib/images";
import { normalizeSearch } from "@/lib/normalize";
import { createClient } from "@/lib/supabase/server";

/*
 * Admin products (products.manage). Reads go through RLS with the user's
 * session: "managers" see hidden products, formats and base prices.
 */

export const ADMIN_PRODUCTS_PAGE_SIZE = 30;
export const PRODUCT_BUCKET = "product-images";

export type VisibilityFilter = "" | "visibles" | "masques";
export type StockFilter = "" | "rupture";
export type PhotoFilter = "" | "sans";

export type AdminProductRow = {
  id: number;
  sku: string | null;
  name: string;
  category: string | null;
  image: string | null;
  formats: number;
  outOfStock: number;
  minPrice: number | null;
  isActive: boolean;
};

type ListRow = {
  id: number;
  sku: string | null;
  name_fr: string;
  name_ar: string;
  is_active: boolean;
  categories: { name_fr: string; name_ar: string } | null;
  product_images: { storage_path: string; position: number }[];
  product_packagings: {
    id: number;
    in_stock: boolean;
    is_active: boolean;
    packaging_prices: { wholesale_price: number } | null;
  }[];
};

/** "%" and "_" typed by the user are searched literally. */
function likeEscape(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listAdminProducts(
  locale: Locale,
  f: { q: string; cat: number | null; vis: VisibilityFilter; stock: StockFilter; photo?: PhotoFilter; page: number },
) {
  const supabase = await createClient();
  const from = (f.page - 1) * ADMIN_PRODUCTS_PAGE_SIZE;

  const stockJoin = f.stock === "rupture" ? "rupture:product_packagings!inner ( id )," : "";
  // "Sans photo": products with no product_images row (anti-join on an alias)
  const photoJoin = f.photo === "sans" ? "nophoto:product_images ( id )," : "";
  let query = supabase
    .from("products")
    .select(
      `id, sku, name_fr, name_ar, is_active,
       categories ( name_fr, name_ar ),
       product_images ( storage_path, position ),
       ${stockJoin}
       ${photoJoin}
       product_packagings ( id, in_stock, is_active, packaging_prices ( wholesale_price ) )`,
      { count: "exact" },
    )
    .order(locale === "ar" ? "name_ar" : "name_fr")
    .order("id")
    .range(from, from + ADMIN_PRODUCTS_PAGE_SIZE - 1);

  const q = normalizeSearch(f.q);
  if (q) query = query.ilike("search_text", `%${likeEscape(q)}%`);
  if (f.cat) query = query.eq("category_id", f.cat);
  if (f.vis === "visibles") query = query.eq("is_active", true);
  if (f.vis === "masques") query = query.eq("is_active", false);
  if (f.stock === "rupture") query = query.eq("rupture.in_stock", false);
  if (f.photo === "sans") query = query.is("nophoto", null);

  const { data, count, error } = await query;
  if (error) throw error;

  const rows: AdminProductRow[] = ((data ?? []) as unknown as ListRow[]).map((p) => {
    const img = [...p.product_images].sort((a, b) => a.position - b.position)[0];
    const prices = p.product_packagings
      .map((k) => k.packaging_prices?.wholesale_price)
      .filter((v): v is number => v != null)
      .map(Number);
    return {
      id: p.id,
      sku: p.sku,
      name: locale === "ar" ? p.name_ar : p.name_fr,
      category: p.categories ? (locale === "ar" ? p.categories.name_ar : p.categories.name_fr) : null,
      image: img ? imageUrl(img.storage_path, "thumb") : null,
      formats: p.product_packagings.length,
      outOfStock: p.product_packagings.filter((k) => !k.in_stock).length,
      minPrice: prices.length ? Math.min(...prices) : null,
      isActive: p.is_active,
    };
  });
  return { rows, total: count ?? 0 };
}

export type AdminCategory = { id: number; name: string };

export async function getAdminCategories(locale: Locale): Promise<AdminCategory[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("categories")
    .select("id, name_fr, name_ar")
    .order("position")
    .order(locale === "ar" ? "name_ar" : "name_fr");
  return (data ?? []).map((c) => ({ id: c.id, name: locale === "ar" ? c.name_ar : c.name_fr }));
}

export type EditorImage = { id: number; path: string; url: string; position: number };
export type EditorFormat = {
  id: number;
  label_fr: string;
  label_ar: string;
  units_per_pack: number;
  price: string;
  is_active: boolean;
  in_stock: boolean;
};
export type PriceChange = {
  id: number;
  at: string;
  format: string;
  oldPrice: number | null;
  newPrice: number | null;
  by: string | null;
};
export type EditorProduct = {
  id: number;
  updated_at: string;
  sku: string;
  category_id: number | null;
  name_fr: string;
  name_ar: string;
  description_fr: string;
  description_ar: string;
  base_unit_fr: string;
  base_unit_ar: string;
  is_active: boolean;
  images: EditorImage[];
  formats: EditorFormat[];
  history: PriceChange[];
  updatedBy: string | null;
};

/** Usernames for some user ids (staff may read profiles); missing ones are left out. */
async function usernames(ids: (string | null)[]) {
  const list = [...new Set(ids.filter((v): v is string => !!v))];
  if (!list.length) return new Map<string, string>();
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, username").in("id", list);
  return new Map((data ?? []).map((p) => [p.id, p.username]));
}

export async function getEditorProduct(locale: Locale, id: number): Promise<EditorProduct | null> {
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("products")
    .select(
      `id, updated_at, updated_by, sku, category_id, name_fr, name_ar, description_fr, description_ar,
       base_unit_fr, base_unit_ar, is_active,
       product_images ( id, storage_path, position ),
       product_packagings ( id, label_fr, label_ar, units_per_pack, position, is_active, in_stock,
                            packaging_prices ( wholesale_price ) )`,
    )
    .eq("id", id)
    .maybeSingle();
  if (!p) return null;

  const formats = [...p.product_packagings].sort((a, b) => a.position - b.position || a.id - b.id);
  const label = new Map(formats.map((k) => [k.id, locale === "ar" ? k.label_ar : k.label_fr]));

  const { data: hist } = formats.length
    ? await supabase
        .from("price_history")
        .select("id, packaging_id, old_price, new_price, changed_by, changed_at")
        .in(
          "packaging_id",
          formats.map((k) => k.id),
        )
        .is("client_id", null)
        .order("changed_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(30)
    : { data: [] };

  const names = await usernames([p.updated_by, ...(hist ?? []).map((h) => h.changed_by)]);

  return {
    id: p.id,
    updated_at: p.updated_at,
    sku: p.sku ?? "",
    category_id: p.category_id,
    name_fr: p.name_fr,
    name_ar: p.name_ar,
    description_fr: p.description_fr ?? "",
    description_ar: p.description_ar ?? "",
    base_unit_fr: p.base_unit_fr,
    base_unit_ar: p.base_unit_ar,
    is_active: p.is_active,
    images: [...p.product_images]
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map((i) => ({
        id: i.id,
        path: i.storage_path,
        url: imageUrl(i.storage_path, "thumb"),
        position: i.position,
      })),
    formats: formats.map((k) => ({
      id: k.id,
      label_fr: k.label_fr,
      label_ar: k.label_ar,
      units_per_pack: k.units_per_pack,
      price: k.packaging_prices ? Number(k.packaging_prices.wholesale_price).toFixed(2) : "",
      is_active: k.is_active,
      in_stock: k.in_stock,
    })),
    history: (hist ?? []).map((h) => ({
      id: h.id,
      at: h.changed_at,
      format: label.get(h.packaging_id) ?? "",
      oldPrice: h.old_price == null ? null : Number(h.old_price),
      newPrice: h.new_price == null ? null : Number(h.new_price),
      by: h.changed_by ? (names.get(h.changed_by) ?? null) : null,
    })),
    updatedBy: p.updated_by ? (names.get(p.updated_by) ?? null) : null,
  };
}

/** Whole catalogue as import rows (product fields on the first line of each reference). */
export async function catalogueRows(): Promise<string[][]> {
  const supabase = await createClient();
  const out: string[][] = [];
  const step = 1000;
  for (let from = 0; ; from += step) {
    const { data, error } = await supabase
      .from("products")
      .select(
        `id, sku, name_fr, name_ar, description_fr, description_ar, base_unit_fr, base_unit_ar,
         categories ( name_fr ),
         product_packagings ( id, label_fr, label_ar, units_per_pack, position, is_active,
                              packaging_prices ( wholesale_price ) )`,
      )
      .order("sku")
      .order("id")
      .range(from, from + step - 1);
    if (error) throw error;
    for (const p of data ?? []) {
      const formats = [...p.product_packagings].sort((a, b) => a.position - b.position || a.id - b.id);
      formats.forEach((k, i) => {
        const first = i === 0;
        const price = k.packaging_prices ? Number(k.packaging_prices.wholesale_price).toFixed(2).replace(".", ",") : "";
        out.push([
          p.sku ?? "",
          first ? (p.categories?.name_fr ?? "") : "",
          first ? p.name_fr : "",
          first ? p.name_ar : "",
          first ? (p.description_fr ?? "") : "",
          first ? (p.description_ar ?? "") : "",
          first ? p.base_unit_fr : "",
          first ? p.base_unit_ar : "",
          k.label_fr,
          k.label_ar,
          String(k.units_per_pack),
          price,
          k.is_active ? "oui" : "non",
        ]);
      });
    }
    if (!data || data.length < step) break;
  }
  return out;
}

/** "312 produits sans photo" on the products list. */
export async function countProductsWithoutPhoto() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("products_without_photo_count");
  if (error) return null;
  return Number(data ?? 0);
}
