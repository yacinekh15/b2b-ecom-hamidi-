import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { can, getViewerForPage } from "@/lib/auth";
import { getProduct } from "@/lib/catalog";
import { lowerFirst } from "@/lib/catalog-text";
import { Gallery } from "@/components/catalog/gallery";
import { ProductPurchase } from "./product-purchase";

async function load(params: PageProps<"/produit/[id]">["params"]) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [viewer, locale] = await Promise.all([getViewerForPage(), getLocale() as Promise<Locale>]);
  const product = await getProduct(viewer, locale, Number(id));
  if (!product) notFound();
  return { viewer, locale, product };
}

export async function generateMetadata({ params }: PageProps<"/produit/[id]">) {
  const { product } = await load(params);
  return { title: product.name, description: product.description ?? undefined };
}

export default async function ProductPage({ params }: PageProps<"/produit/[id]">) {
  const { viewer, locale, product: p } = await load(params);
  const [t, tc] = await Promise.all([getTranslations("product"), getTranslations("catalog")]);

  const sold = p.formats.map((f) =>
    f.units === 1 && /^à l/i.test(f.label)
      ? lowerFirst(f.label, locale)
      : locale === "ar"
        ? f.label
        : "par " + lowerFirst(f.label, locale),
  );
  const soldList = sold.join(` ${t("or")} `);

  return (
    <main className="mx-auto max-w-[1200px] px-4 pt-6 pb-14 sm:px-6">
      <Link href="/catalogue" className="inline-flex h-12 items-center gap-2 font-semibold no-underline">
        {t("back")}
      </Link>
      <nav aria-label={t("breadcrumb")} className="mt-1 mb-6 text-[16px] text-muted">
        <Link href="/catalogue" className="text-muted">
          {t("catalog")}
        </Link>
        {p.categoryName && p.categoryId ? (
          <>
            {" › "}
            <Link href={`/catalogue?cat=${p.categoryId}`} className="text-muted">
              {p.categoryName}
            </Link>
          </>
        ) : null}
        {" › "}
        <span aria-current="page">{p.name}</span>
      </nav>

      <div className="flex flex-wrap items-start gap-10">
        <div className="min-w-0 flex-[1_1_420px]">
          <Gallery images={p.images} thumbs={p.thumbs} name={p.name} large />
        </div>
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-5">
          <div>
            {p.sku ? <span className="text-muted">{tc("ref", { sku: p.sku })}</span> : null}
            <h1 className="mt-1 mb-0 text-[30px] leading-tight font-bold sm:text-[36px]">{p.name}</h1>
            <p className="mt-2 mb-0 text-[20px] text-gray-700">{t("soldAs", { list: soldList })}</p>
          </div>

          <ProductPurchase product={p} canOrder={can(viewer, "orders.create")} />
          {viewer ? null : (
            <Link
              href={`/connexion?suivant=${encodeURIComponent(`/produit/${p.id}`)}`}
              className="flex h-[60px] items-center justify-center gap-2 rounded-xl border-2 border-primary text-center text-[19px] font-semibold text-primary no-underline hover:bg-primary-tint"
            >
              {tc("loginToSee")}
            </Link>
          )}

          <div className="flex items-start gap-3 rounded-xl bg-primary-tint-2 px-[18px] py-4">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#0B5CAD"
              strokeWidth="2"
              aria-hidden="true"
              className="mt-0.5 flex-none"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8h.01M11 12h1v5h1" />
            </svg>
            <span>{t.rich("info", { strong: (c) => <strong>{c}</strong> })}</span>
          </div>

          {p.description ? (
            <div>
              <h2 className="mt-0 mb-2 text-[22px] font-bold">{t("description")}</h2>
              <p className="m-0 whitespace-pre-line text-gray-700">{p.description}</p>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
