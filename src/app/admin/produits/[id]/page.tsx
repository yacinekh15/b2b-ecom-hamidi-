import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { requirePermission } from "@/lib/auth";
import { getAdminCategories, getEditorProduct, type EditorProduct } from "@/lib/admin-products";
import { formatDate, formatMoney } from "@/lib/format";
import { buttonClasses } from "@/components/ui/button";
import { PhotoManager } from "@/components/admin/photo-manager";
import { ProductEditor } from "@/components/admin/product-editor";

export default async function EditProductPage({ params, searchParams }: PageProps<"/admin/produits/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [, locale] = await Promise.all([
    requirePermission("products.manage", `/admin/produits/${encodeURIComponent(id)}`),
    getLocale() as Promise<Locale>,
  ]);
  if (!/^\d{1,12}$/.test(id)) notFound();
  const [product, categories] = await Promise.all([getEditorProduct(locale, Number(id)), getAdminCategories(locale)]);
  if (!product) notFound();
  const t = await getTranslations("adminProducts.editor");
  const name = locale === "ar" ? product.name_ar : product.name_fr;
  const when = (v: string) =>
    formatDate(v, locale, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <Link href="/admin/produits" className="self-start font-semibold">
        {t("back")}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("editTitle", { name })}</h1>
        {product.is_active ? (
          <Link
            href={`/produit/${product.id}`}
            target="_blank"
            className={buttonClasses("secondary", "md", "text-ink hover:text-ink")}
          >
            {t("viewInCatalog")}
          </Link>
        ) : null}
      </div>
      {sp.cree ? (
        <p role="status" className="m-0 rounded-[14px] border border-green-300 bg-[#F0FDF4] px-5 py-4 text-green-900">
          <strong>{t("created")}</strong> {t("createdHint")}
        </p>
      ) : null}
      <ProductEditor
        product={product}
        categories={categories}
        photos={<PhotoManager productId={product.id} images={product.images} />}
        history={<PriceHistory product={product} locale={locale} when={when} />}
        lastChange={
          product.updatedBy
            ? t.rich("lastChangeBy", {
                name: product.updatedBy,
                date: when(product.updated_at),
                b: (c) => <strong className="text-ink">{c}</strong>,
              })
            : t("lastChange", { date: when(product.updated_at) })
        }
      />
    </>
  );
}

async function PriceHistory({
  product,
  locale,
  when,
}: {
  product: EditorProduct;
  locale: Locale;
  when: (v: string) => string;
}) {
  const t = await getTranslations("adminProducts.history");
  return (
    <section
      className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5 md:p-6"
      aria-labelledby="ph"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ph" className="m-0 text-[22px] font-bold">
          {t("title")}
        </h2>
        <span className="text-[15px] text-muted">{t("auto")}</span>
      </div>
      {product.history.length === 0 ? (
        <p className="m-0 text-muted">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("title")}>
          <table className="w-full border-collapse text-[16px]">
            <thead>
              <tr className="border-b border-line text-start text-[15px] text-muted">
                <th className="px-2.5 py-2 text-start font-semibold">{t("date")}</th>
                <th className="px-2.5 py-2 text-start font-semibold">{t("format")}</th>
                <th className="px-2.5 py-2 text-end font-semibold">{t("old")}</th>
                <th className="px-2.5 py-2 text-end font-semibold">{t("new")}</th>
                <th className="px-2.5 py-2 text-start font-semibold">{t("by")}</th>
              </tr>
            </thead>
            <tbody>
              {product.history.map((h) => {
                const trend =
                  h.oldPrice == null || h.newPrice == null
                    ? null
                    : h.newPrice > h.oldPrice
                      ? "up"
                      : h.newPrice < h.oldPrice
                        ? "down"
                        : null;
                return (
                  <tr key={h.id} className="border-b border-line last:border-0">
                    <td className="num px-2.5 py-2.5 whitespace-nowrap">{when(h.at)}</td>
                    <td className="px-2.5 py-2.5">{h.format || "—"}</td>
                    <td className="num px-2.5 py-2.5 text-end whitespace-nowrap text-muted">
                      {h.oldPrice == null ? t("first") : formatMoney(h.oldPrice, locale)}
                    </td>
                    <td className="num px-2.5 py-2.5 text-end whitespace-nowrap">
                      <strong>{h.newPrice == null ? "—" : formatMoney(h.newPrice, locale)}</strong>
                      {trend ? (
                        <span
                          className={
                            trend === "up" ? "ms-2 text-[14px] text-[#991B1B]" : "ms-2 text-[14px] text-green-800"
                          }
                        >
                          {t(trend)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2.5 py-2.5">{h.by ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="m-0 text-[15px] text-muted">{t("clientNote")}</p>
    </section>
  );
}
