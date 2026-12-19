"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { checkPermission } from "@/lib/auth";
import { PRODUCT_BUCKET } from "@/lib/admin-products";
import { isR2Key, thumbKeyOf } from "@/lib/images";
import { deleteR2Files } from "@/lib/r2-server";
import { MAX_IMPORT_ROWS } from "@/lib/import-format";
import { createClient } from "@/lib/supabase/server";

/*
 * Product actions (products.manage). Each one re-checks the permission on
 * the server; RLS ("managers write …") and save_product / import_products
 * in the database enforce the rest. Prices typed by staff are base prices
 * stored by the database, never client prices computed here.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function guard(): Promise<{ ok: true; loc: Locale } | { ok: false; error: string }> {
  const loc = (await getLocale()) as Locale;
  const auth = await checkPermission("products.manage");
  if (!auth.ok) {
    const t = await getTranslations({ locale: loc, namespace: "orders.errors" });
    return { ok: false, error: auth.error === "auth" ? t("session") : t("notAllowed") };
  }
  return { ok: true, loc };
}

async function generic(loc: Locale) {
  return (await getTranslations({ locale: loc, namespace: "adminProducts.errors" }))("generic");
}

function revalidateProduct(id?: number) {
  revalidatePath("/admin/produits");
  if (id) revalidatePath(`/admin/produits/${id}`);
  revalidatePath("/", "layout");
}

// ---------- Save product ------------------------------------------------

const price = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s  ]/g, "").replace(",", "."))
  .pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/));

const productInput = z.object({
  id: z.number().int().positive().nullable(),
  updated_at: z.string().max(40).nullable(),
  sku: z.string().trim().max(40),
  category_id: z.number().int().positive().nullable(),
  name_fr: z.string().trim().max(200),
  name_ar: z.string().trim().max(200),
  description_fr: z.string().max(4000),
  description_ar: z.string().max(4000),
  base_unit_fr: z.string().trim().max(60),
  base_unit_ar: z.string().trim().max(60),
  is_active: z.boolean(),
  formats: z
    .array(
      z.object({
        id: z.number().int().positive().nullable(),
        label_fr: z.string().trim().max(80),
        label_ar: z.string().trim().max(80),
        units_per_pack: z.number().int(),
        price: z.string().max(20),
        is_active: z.boolean(),
        in_stock: z.boolean(),
      }),
    )
    .max(50),
});
export type ProductInput = z.input<typeof productInput>;

const SAVE_ERRORS = new Set([
  "sku_invalid",
  "sku_taken",
  "names_required",
  "category_missing",
  "formats_required",
  "format_name_required",
  "format_duplicate",
  "units_invalid",
  "price_invalid",
  "not_found",
  "changed",
  "format_missing",
  "format_in_orders",
]);

export async function saveProduct(input: ProductInput): Promise<Result<{ id: number }>> {
  const g = await guard();
  if (!g.ok) return g;
  const t = await getTranslations({ locale: g.loc, namespace: "adminProducts.errors" });

  const parsed = productInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: t("generic") };
  const v = parsed.data;

  const formats = [];
  for (const f of v.formats) {
    const p = price.safeParse(f.price);
    if (!p.success) return { ok: false, error: t("price_invalid", { value: f.label_fr }) };
    formats.push({ ...f, price: p.data });
  }

  const supabase = await createClient();
  const { formats: _f, ...product } = v;
  void _f;
  const { data, error } = await supabase.rpc("save_product", { p_product: product, p_formats: formats });
  if (error) {
    const code = error.details ?? "";
    if (SAVE_ERRORS.has(code)) return { ok: false, error: t(code as "changed", { value: error.hint ?? "" }) };
    if (error.code === "42501") return { ok: false, error: t("notAllowed") };
    console.error("save_product", error);
    return { ok: false, error: t("generic") };
  }
  revalidateProduct(data);
  return { ok: true, id: data };
}

// ---------- Photos ------------------------------------------------------

const PATH = /^products\/(\d{1,12})\/[0-9a-f-]{36}\.(webp|jpg)$/;

async function renumber(supabase: Awaited<ReturnType<typeof createClient>>, productId: number, ids: number[]) {
  const results = await Promise.all(
    ids.map((id, position) =>
      supabase.from("product_images").update({ position }).eq("id", id).eq("product_id", productId),
    ),
  );
  return results.find((r) => r.error)?.error ?? null;
}

/**
 * Records photos the browser already uploaded to R2 (keys from r2-sign:
 * `products/{product_id}/{uuid}.webp` and its `_thumb` twin).
 * `name` (bulk photos) is the original file name, unique per product.
 */
export async function addProductImages(
  productId: number,
  items: { path: string; thumb: string; name?: string; position?: number }[],
): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  if (!Number.isInteger(productId) || items.length === 0 || items.length > 50) {
    return { ok: false, error: await generic(g.loc) };
  }
  for (const i of items) {
    const m = PATH.exec(i.path);
    if (!m || Number(m[1]) !== productId || i.thumb !== thumbKeyOf(i.path)) {
      return { ok: false, error: await generic(g.loc) };
    }
    if (i.name !== undefined && (typeof i.name !== "string" || !i.name || i.name.length > 200)) {
      return { ok: false, error: await generic(g.loc) };
    }
  }
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("product_images")
    .select("id, position")
    .eq("product_id", productId)
    .order("position")
    .order("id");
  const base = existing?.length ?? 0;
  const { data: inserted, error } = await supabase
    .from("product_images")
    .insert(
      items.map((i, n) => ({
        product_id: productId,
        storage_path: i.path,
        thumb_path: i.thumb,
        original_name: i.name ?? null,
        position: i.position ?? base + n,
      })),
    )
    .select("id, position");
  if (error || !inserted) {
    console.error("add images", error);
    return { ok: false, error: await generic(g.loc) };
  }

  // Photos with a set place (bulk "-2", "-3"…) go before existing ones at the same place
  const all = [...inserted.map((r) => ({ ...r, fresh: 0 })), ...(existing ?? []).map((r) => ({ ...r, fresh: 1 }))].sort(
    (a, b) => a.position - b.position || a.fresh - b.fresh || a.id - b.id,
  );
  const err = await renumber(
    supabase,
    productId,
    all.map((r) => r.id),
  );
  if (err) return { ok: false, error: await generic(g.loc) };
  revalidateProduct(productId);
  return { ok: true };
}

export async function reorderProductImages(productId: number, ids: number[]): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  if (!Number.isInteger(productId) || ids.length > 100 || ids.some((i) => !Number.isInteger(i))) {
    return { ok: false, error: await generic(g.loc) };
  }
  const supabase = await createClient();
  const err = await renumber(supabase, productId, ids);
  if (err) return { ok: false, error: await generic(g.loc) };
  revalidateProduct(productId);
  return { ok: true };
}

export async function deleteProductImage(imageId: number): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  const supabase = await createClient();
  const { data: img } = await supabase
    .from("product_images")
    .select("id, product_id, storage_path, thumb_path")
    .eq("id", imageId)
    .maybeSingle();
  if (!img) return { ok: false, error: await generic(g.loc) };

  const { error } = await supabase.from("product_images").delete().eq("id", imageId);
  if (error) return { ok: false, error: await generic(g.loc) };
  // The row is gone; a file left behind is harmless, so this one is best effort
  if (isR2Key(img.storage_path)) await deleteR2Files([img.storage_path, img.thumb_path]);
  else {
    const { error: se } = await supabase.storage.from(PRODUCT_BUCKET).remove([img.storage_path]);
    if (se) console.error("remove photo file", se);
  }

  const { data: rest } = await supabase
    .from("product_images")
    .select("id")
    .eq("product_id", img.product_id)
    .order("position")
    .order("id");
  await renumber(
    supabase,
    img.product_id,
    (rest ?? []).map((r) => r.id),
  );
  revalidateProduct(img.product_id);
  return { ok: true };
}

/** Bulk photos: product ids for references (case ignored). */
export async function productsBySku(skus: string[]): Promise<Result<{ map: Record<string, number> }>> {
  const g = await guard();
  if (!g.ok) return g;
  const list = [...new Set(skus.map((s) => s.trim().toLowerCase()).filter((s) => /^[a-z0-9._-]{1,40}$/.test(s)))];
  if (list.length > 2000) return { ok: false, error: await generic(g.loc) };
  const supabase = await createClient();
  const map: Record<string, number> = {};
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200);
    // ilike with no wildcard = equality without case; "_" and "%" are escaped
    const or = chunk.map((s) => `sku.ilike.${s.replace(/[_%\\]/g, (c) => `\\${c}`)}`).join(",");
    const { data, error } = await supabase.from("products").select("id, sku").or(or);
    if (error) return { ok: false, error: await generic(g.loc) };
    for (const p of data ?? []) if (p.sku) map[p.sku.toLowerCase()] = p.id;
  }
  return { ok: true, map };
}

/**
 * Bulk photos: what each product already has (count, and the original file
 * names, so a re-dropped folder skips photos already uploaded).
 */
export async function existingPhotos(
  productIds: number[],
): Promise<Result<{ byProduct: Record<number, { count: number; names: string[] }> }>> {
  const g = await guard();
  if (!g.ok) return g;
  const ids = [...new Set(productIds)].filter((i) => Number.isInteger(i) && i > 0);
  if (ids.length > 5000) return { ok: false, error: await generic(g.loc) };
  const supabase = await createClient();
  const byProduct: Record<number, { count: number; names: string[] }> = {};
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await supabase
      .from("product_images")
      .select("product_id, original_name")
      .in("product_id", ids.slice(i, i + 300))
      .limit(10000);
    if (error) return { ok: false, error: await generic(g.loc) };
    for (const r of data ?? []) {
      const e = (byProduct[r.product_id] ??= { count: 0, names: [] });
      e.count++;
      if (r.original_name) e.names.push(r.original_name);
    }
  }
  return { ok: true, byProduct };
}

/** Bulk photos, "Remplacer": removes every photo of these products (rows, then files). */
export async function clearProductPhotos(productIds: number[]): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  const ids = [...new Set(productIds)].filter((i) => Number.isInteger(i) && i > 0);
  if (ids.length === 0 || ids.length > 50) return { ok: false, error: await generic(g.loc) };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_images")
    .delete()
    .in("product_id", ids)
    .select("storage_path, thumb_path");
  if (error) return { ok: false, error: await generic(g.loc) };
  const rows = data ?? [];
  await deleteR2Files(rows.flatMap((r) => [r.storage_path, r.thumb_path]));
  const legacy = rows.map((r) => r.storage_path).filter((p) => !isR2Key(p));
  if (legacy.length) await supabase.storage.from(PRODUCT_BUCKET).remove(legacy);
  for (const id of ids) revalidateProduct(id);
  return { ok: true };
}

// ---------- CSV import --------------------------------------------------

const cell = z.string().max(4000).optional();
const importRow = z.object({
  line: z.number().int().positive(),
  reference: cell,
  categorie: cell,
  nom_fr: cell,
  nom_ar: cell,
  description_fr: cell,
  description_ar: cell,
  unite_fr: cell,
  unite_ar: cell,
  format_fr: cell,
  format_ar: cell,
  contient: cell,
  prix: cell,
  visible: cell,
});
export type ImportRow = z.input<typeof importRow>;

export type ImportResult = {
  ok: boolean;
  dryRun: boolean;
  rows: number;
  errors: { line: number; message: string }[];
  productsCreated: number;
  productsUpdated: number;
  formatsCreated: number;
  formatsUpdated: number;
  categoriesCreated: number;
  formatsHidden: number;
  /** first lines of the file, with what will happen to each */
  preview: {
    line: number;
    ref: string;
    name: string;
    format: string;
    price: string;
    status: "new" | "newFormat" | "update";
  }[];
};

export async function runImport(
  rows: ImportRow[],
  opts: { dryRun: boolean; hideMissing: boolean },
): Promise<Result<{ result: ImportResult }>> {
  const g = await guard();
  if (!g.ok) return g;
  const t = await getTranslations({ locale: g.loc, namespace: "adminImport" });
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: t("errors.empty") };
  if (rows.length > MAX_IMPORT_ROWS) return { ok: false, error: t("errors.tooMany") };
  const parsed = z.array(importRow).safeParse(rows);
  if (!parsed.success) return { ok: false, error: t("errors.unreadable") };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_products", {
    p_rows: parsed.data,
    p_dry_run: opts.dryRun,
    p_hide_missing_formats: opts.hideMissing,
  });
  if (error) {
    console.error("import_products", error);
    return { ok: false, error: error.code === "42501" ? t("errors.notAllowed") : t("errors.generic") };
  }
  const r = data as {
    ok: boolean;
    dry_run: boolean;
    rows?: number;
    errors?: { line: number; message: string }[];
    products_created?: number;
    products_updated?: number;
    formats_created?: number;
    formats_updated?: number;
    categories_created?: number;
    formats_hidden?: number;
  };

  // What happens to the first lines (for the preview table)
  const head = parsed.data.slice(0, 50);
  const refs = [...new Set(head.map((x) => (x.reference ?? "").trim().toLowerCase()).filter(Boolean))];
  const known = new Map<string, Set<string>>();
  if (refs.length) {
    const or = refs
      .filter((s) => /^[a-z0-9._-]{1,40}$/.test(s))
      .map((s) => `sku.ilike.${s.replace(/[_%\\]/g, (c) => `\\${c}`)}`)
      .join(",");
    if (or) {
      const { data: prods } = await supabase.from("products").select("sku, product_packagings ( label_fr )").or(or);
      for (const p of prods ?? []) {
        if (p.sku) known.set(p.sku.toLowerCase(), new Set(p.product_packagings.map((k) => k.label_fr.toLowerCase())));
      }
    }
  }
  const firstName = new Map<string, string>();
  for (const x of parsed.data) {
    const k = (x.reference ?? "").trim().toLowerCase();
    if (k && !firstName.has(k)) firstName.set(k, (g.loc === "ar" ? x.nom_ar || x.nom_fr : x.nom_fr) ?? "");
  }
  const preview = head.map((x) => {
    const ref = (x.reference ?? "").trim();
    const formats = known.get(ref.toLowerCase());
    const format = (x.format_fr ?? "").trim();
    return {
      line: x.line,
      ref,
      name: firstName.get(ref.toLowerCase()) ?? "",
      format,
      price: (x.prix ?? "").trim(),
      status: !formats
        ? ("new" as const)
        : formats.has(format.toLowerCase())
          ? ("update" as const)
          : ("newFormat" as const),
    };
  });

  if (r.ok && !opts.dryRun) revalidateProduct();

  const byLine = new Map(parsed.data.map((x) => [x.line, x]));
  const errors = (r.errors ?? []).map((e) => ({
    line: e.line,
    message: importErrorText(e.message, byLine.get(e.line), t),
  }));

  return {
    ok: true,
    result: {
      ok: r.ok,
      dryRun: r.dry_run,
      rows: r.rows ?? parsed.data.length,
      errors,
      productsCreated: r.products_created ?? 0,
      productsUpdated: r.products_updated ?? 0,
      formatsCreated: r.formats_created ?? 0,
      formatsUpdated: r.formats_updated ?? 0,
      categoriesCreated: r.categories_created ?? 0,
      formatsHidden: r.formats_hidden ?? 0,
      preview,
    },
  };
}

type ImportT = Awaited<ReturnType<typeof getTranslations<"adminImport">>>;

/** import_products() answers in French; give the same sentence in the user's language, with the value read. */
function importErrorText(message: string, row: z.infer<typeof importRow> | undefined, t: ImportT) {
  const read = (v: string | undefined) => (v && v.trim() ? ` ${t("db.valueRead", { value: v.trim() })}` : "");
  let m: RegExpExecArray | null;
  if (message === "Le fichier est vide.") return t("errors.empty");
  if (message.startsWith("Maximum 5 000 lignes")) return t("errors.tooMany");
  if (message === "Référence manquante.") return t("db.refMissing");
  if ((m = /^Référence « (.*) » invalide/.exec(message))) return t("db.refInvalid", { value: m[1] });
  if (message.startsWith("Format manquant")) return t("db.formatMissing");
  if (message.startsWith("« contient »")) return t("db.unitsInvalid") + read(row?.contient);
  if (message.startsWith("Prix invalide")) return t("db.priceInvalid") + read(row?.prix);
  if (message.startsWith("« visible »")) return t("db.visibleInvalid") + read(row?.visible);
  if ((m = /^Le format « (.*) » apparaît deux fois pour la référence (.*)\.$/.exec(message))) {
    return t("db.formatTwice", { format: m[1], ref: m[2] });
  }
  if ((m = /^Nouveau produit (.*) : nom_fr et nom_ar/.exec(message))) return t("db.namesRequired", { ref: m[1] });
  if (message.startsWith("Erreur à l'enregistrement")) return t("db.saveFailed");
  return message;
}
