import Form from "next/form";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { requirePermission } from "@/lib/auth";
import {
  ADMIN_PRODUCTS_PAGE_SIZE,
  countProductsWithoutPhoto,
  getAdminCategories,
  listAdminProducts,
  type PhotoFilter,
  type StockFilter,
  type VisibilityFilter,
} from "@/lib/admin-products";
import { formatInt, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buttonClasses } from "@/components/ui/button";
import { Pagination } from "@/components/catalog/pagination";

const select = "h-12 rounded-[10px] border-2 border-line-strong bg-surface px-3";

export default async function AdminProductsPage({ searchParams }: PageProps<"/admin/produits">) {
  const [, locale, sp] = await Promise.all([
    requirePermission("products.manage", "/admin/produits"),
    getLocale() as Promise<Locale>,
    searchParams,
  ]);
  const t = await getTranslations("adminProducts");
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const q = one(sp.q).slice(0, 60);
  const catParam = one(sp.categorie);
  const cat = /^\d{1,12}$/.test(catParam) ? Number(catParam) : null;
  const vis = (["visibles", "masques"].includes(one(sp.statut)) ? one(sp.statut) : "") as VisibilityFilter;
  const stock = (one(sp.stock) === "rupture" ? "rupture" : "") as StockFilter;
  const photo = (one(sp.photo) === "sans" ? "sans" : "") as PhotoFilter;
  const page = Math.max(1, Math.min(10_000, parseInt(one(sp.page), 10) || 1));

  const [{ rows, total }, categories, withoutPhoto] = await Promise.all([
    listAdminProducts(locale, { q, cat, vis, stock, photo, page }),
    getAdminCategories(locale),
    countProductsWithoutPhoto(),
  ]);
  const pages = Math.max(1, Math.ceil(total / ADMIN_PRODUCTS_PAGE_SIZE));
  const filtered = !!(q || cat || vis || stock || photo);

  const href = (n: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (cat) params.set("categorie", String(cat));
    if (vis) params.set("statut", vis);
    if (stock) params.set("stock", stock);
    if (photo) params.set("photo", photo);
    if (n > 1) params.set("page", String(n));
    const s = params.toString();
    return `/admin/produits${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/admin/import" className={buttonClasses("secondary", "md", "h-12 text-ink hover:text-ink")}>
            {t("importLink")}
          </Link>
          <Link
            href="/admin/produits/nouveau"
            className={buttonClasses("primary", "md", "h-12 text-white hover:text-white")}
          >
            {t("new")}
          </Link>
        </div>
      </div>

      <Form
        role="search"
        action="/admin/produits"
        className="flex flex-wrap items-end gap-3 rounded-[14px] border border-line bg-surface p-4"
      >
        <div className="flex min-w-[220px] flex-1 flex-col gap-1">
          <label htmlFor="pq" className="text-[15px] font-semibold">
            {t("search")}
          </label>
          <input
            id="pq"
            name="q"
            type="search"
            defaultValue={q}
            placeholder={t("searchPlaceholder")}
            className="h-12 rounded-[10px] border-2 border-line-strong bg-surface px-3.5"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="pc" className="text-[15px] font-semibold">
            {t("category")}
          </label>
          <select id="pc" name="categorie" defaultValue={cat ? String(cat) : ""} className={select}>
            <option value="">{t("allCategories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="ps" className="text-[15px] font-semibold">
            {t("visibility")}
          </label>
          <select id="ps" name="statut" defaultValue={vis} className={select}>
            <option value="">{t("visAll")}</option>
            <option value="visibles">{t("visShown")}</option>
            <option value="masques">{t("visHidden")}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="pk" className="text-[15px] font-semibold">
            {t("stock")}
          </label>
          <select id="pk" name="stock" defaultValue={stock} className={select}>
            <option value="">{t("stockAll")}</option>
            <option value="rupture">{t("stockOut")}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="pp" className="text-[15px] font-semibold">
            {t("photoFilter")}
          </label>
          <select id="pp" name="photo" defaultValue={photo} className={select}>
            <option value="">{t("photoAll")}</option>
            <option value="sans">{t("photoNone")}</option>
          </select>
        </div>
        <button type="submit" className={buttonClasses("primary", "md", "h-12")}>
          {t("filter")}
        </button>
        {filtered ? (
          <Link href="/admin/produits" className={buttonClasses("ghost", "md", "h-12")}>
            {t("reset")}
          </Link>
        ) : null}
      </Form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-muted" role="status">
          {t("count", { count: total, n: formatInt(total) })}
        </p>
        {withoutPhoto ? (
          <Link
            href="/admin/produits?photo=sans"
            className="rounded-3xl border border-amber-200 bg-amber-50 px-3.5 py-2 font-semibold text-amber-800 no-underline hover:text-amber-800"
            data-testid="without-photo"
          >
            {t("withoutPhoto", { count: withoutPhoto, n: formatInt(withoutPhoto) })}
          </Link>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="m-0 rounded-[14px] border border-line bg-surface p-6 text-center text-muted">
          {filtered ? t("emptyFiltered") : t("empty")}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {rows.map((p) => (
            <li
              key={p.id}
              data-admin-product={p.sku ?? ""}
              className="grid grid-cols-[64px_1fr] items-center gap-x-4 gap-y-2 rounded-[14px] border border-line bg-surface p-3 md:grid-cols-[64px_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto_auto]"
            >
              <div className="row-span-2 size-16 overflow-hidden rounded-[10px] bg-gray-100 md:row-span-1">
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image} alt="" className="size-full object-cover" loading="lazy" />
                ) : null}
              </div>
              <div className="min-w-0">
                <Link href={`/admin/produits/${p.id}`} className="font-semibold text-ink hover:text-primary">
                  {p.name}
                </Link>
                <div className="text-[15px] text-muted">
                  {t("ref")} {p.sku ?? "—"}
                  {p.category ? <span className="md:hidden"> · {p.category}</span> : null}
                </div>
              </div>
              <div className="text-[15px] max-md:hidden">{p.category ?? "—"}</div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] max-md:col-start-2">
                <span>{t("formats", { count: p.formats })}</span>
                {p.minPrice != null ? (
                  <span className="num">{t("from", { price: formatMoney(p.minPrice, locale) })}</span>
                ) : null}
                {p.outOfStock ? (
                  <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-semibold text-[#92400E]">
                    {t("outCount", { count: p.outOfStock })}
                  </span>
                ) : null}
              </div>
              <span
                className={cn(
                  "justify-self-start rounded-full px-3 py-1 text-[15px] font-semibold max-md:col-start-2",
                  p.isActive ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#E5E7EB] text-[#374151]",
                )}
              >
                {p.isActive ? t("shown") : t("hidden")}
              </span>
              <Link
                href={`/admin/produits/${p.id}`}
                aria-label={t("editLabel", { name: p.name })}
                className={buttonClasses("secondary", "sm", "text-ink hover:text-ink max-md:col-start-2")}
              >
                {t("edit")}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Pagination page={page} pages={pages} hrefFor={href} />
    </>
  );
}
