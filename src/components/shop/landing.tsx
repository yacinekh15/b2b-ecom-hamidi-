import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { getCategories, getLandingProducts } from "@/lib/catalog";
import type { CatalogProduct } from "@/lib/catalog-types";
import type { ShopSettings } from "@/lib/settings";
import { PhotoIcon } from "@/components/catalog/product-thumb";
import { buttonClasses } from "@/components/ui/button";

function telHref(phone: string) {
  return `tel:${phone.replace(/\s/g, "")}`;
}

/** Landing page for visitors: who we are, categories, a grid of products, how to order. */
export async function Landing({ settings, signedIn }: { settings: ShopSettings; signedIn: boolean }) {
  // Signed-in users order from the catalogue on "/"
  const catalog = signedIn ? "/" : "/catalogue";
  const locale = (await getLocale()) as Locale;
  const [t, tc, { products, total }, categories] = await Promise.all([
    getTranslations("landing"),
    getTranslations("common"),
    getLandingProducts(locale),
    getCategories(locale),
  ]);
  const name = settings.companyName ?? tc("brandFallback");
  const phone = settings.companyPhone;
  const topCategories = categories.filter((c) => c.parentId == null);

  return (
    <main>
      {/* Hero */}
      <section className="border-b border-primary-border bg-primary-tint">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:py-14">
          <div className="flex-1">
            <p className="m-0 font-semibold text-primary">{name}</p>
            <h1 className="mt-2 mb-0 text-[32px] leading-tight font-bold md:text-[44px]">{t("title")}</h1>
            <p className="mt-4 mb-0 max-w-[620px] text-[19px] text-gray-700">{t("subtitle")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href={catalog} className={buttonClasses("primary", "lg", "text-white hover:text-white")}>
                {signedIn ? t("orderNow") : t("seeCatalog")}
              </Link>
              {signedIn ? (
                <Link href="/mes-commandes" className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}>
                  {t("myOrders")}
                </Link>
              ) : (
                <Link href="/connexion" className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}>
                  {t("login")}
                </Link>
              )}
            </div>
          </div>
          {settings.logoUrl ? (
            <div className="flex flex-none justify-center md:w-[320px]">
              {/* eslint-disable-next-line @next/next/no-img-element -- logo from Supabase Storage */}
              <img
                src={settings.logoUrl}
                alt={name}
                className="max-h-56 w-auto max-w-full rounded-2xl bg-surface object-contain p-5 shadow-sm"
              />
            </div>
          ) : null}
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        {/* Categories */}
        {topCategories.length > 0 ? (
          <section aria-labelledby="landing-categories" className="pt-10">
            <h2 id="landing-categories" className="m-0 text-[26px] font-bold">
              {t("categories")}
            </h2>
            <ul className="m-0 mt-4 flex list-none flex-wrap gap-2.5 p-0">
              {topCategories.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`${catalog}?cat=${c.id}`}
                    className="flex h-12 items-center rounded-3xl border-2 border-line bg-surface px-[18px] font-semibold text-ink no-underline hover:border-gray-400 hover:text-ink"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Products grid */}
        <section aria-labelledby="landing-products" className="pt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="landing-products" className="m-0 text-[26px] font-bold">
              {t("products")}
            </h2>
            {total > products.length ? (
              <Link href={catalog} className="font-semibold">
                {t("seeAll", { count: total })}
              </Link>
            ) : null}
          </div>
          {products.length === 0 ? (
            <p className="mt-4 rounded-[14px] border border-line bg-surface p-6 text-center text-muted">
              {t("noProducts")}
            </p>
          ) : (
            <ul
              className="m-0 mt-4 grid list-none grid-cols-2 gap-3 p-0 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
              data-testid="landing-products"
            >
              {products.map((p) => (
                <li key={p.id}>
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex justify-center">
            <Link href={catalog} className={buttonClasses("primary", "lg", "text-white hover:text-white")}>
              {t("seeCatalog")}
            </Link>
          </div>
        </section>

        {/* How to order */}
        <section aria-labelledby="landing-how" className="py-12">
          <h2 id="landing-how" className="m-0 text-[26px] font-bold">
            {t("howTitle")}
          </h2>
          <ol className="m-0 mt-4 grid list-none gap-4 p-0 md:grid-cols-3">
            {(["step1", "step2", "step3"] as const).map((k, i) => (
              <li key={k} className="flex gap-4 rounded-[14px] border border-line bg-surface p-5">
                <span
                  aria-hidden="true"
                  className="num flex size-11 flex-none items-center justify-center rounded-full bg-primary text-[20px] font-bold text-white"
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="m-0 text-[19px] font-bold">{t(`${k}Title`)}</h3>
                  <p className="mt-1 mb-0 text-gray-700">{t(`${k}Text`)}</p>
                </div>
              </li>
            ))}
          </ol>
          {phone || settings.companyAddress ? (
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[14px] border border-primary-border bg-primary-tint-2 p-5">
              <div className="flex-[1_1_300px]">
                <h3 className="m-0 text-[19px] font-bold">{t("contactTitle")}</h3>
                {settings.companyAddress ? <p className="mt-1 mb-0 text-gray-700">{settings.companyAddress}</p> : null}
              </div>
              {phone ? (
                <a href={telHref(phone)} className={buttonClasses("primary", "lg", "text-white hover:text-white")}>
                  {t("call")} <span className="num">{phone}</span>
                </a>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}

async function ProductCard({ product: p }: { product: CatalogProduct }) {
  const t = await getTranslations("landing");
  const tc = await getTranslations("catalog");
  const img = p.thumbs[0];
  const allOut = p.formats.length > 0 && p.formats.every((f) => !f.inStock);
  return (
    <Link
      href={`/produit/${p.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-[14px] border border-line bg-surface text-ink no-underline hover:border-gray-400 hover:text-ink"
    >
      <span className="relative flex aspect-square items-center justify-center bg-gray-100 text-gray-500">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element -- thumbnail from R2, already resized
          <img
            src={img}
            alt={tc("photoOf", { name: p.name })}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <PhotoIcon size={40} />
        )}
        {allOut ? (
          <span className="absolute start-2 top-2 rounded-md bg-red-50 px-2 py-1 text-[14px] font-semibold text-red-800">
            {tc("outOfStock")}
          </span>
        ) : null}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        {p.categoryName ? <span className="text-[14px] text-muted">{p.categoryName}</span> : null}
        <span className="text-[17px] leading-snug font-bold">{p.name}</span>
        {p.formats.length > 0 ? (
          <span className="text-[15px] text-gray-700">{p.formats.map((f) => f.label).join(" · ")}</span>
        ) : null}
        <span className="mt-auto pt-2 font-semibold text-primary group-hover:underline">{t("seeProduct")}</span>
      </span>
    </Link>
  );
}
