import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { can, getViewerForPage } from "@/lib/auth";
import { getCatalogPage, PAGE_SIZE, type CatalogSort } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { Pagination } from "@/components/catalog/pagination";
import { QuickOrderBar, QuickOrderList } from "@/components/catalog/quick-order-list";
import { SortSelect } from "@/components/catalog/sort-select";

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export type CatalogSearchParams = Record<string, string | string[] | undefined>;

/** The catalogue (quick-order list); served at / for signed-in users and at /catalogue for everyone. */
export async function CatalogView({ sp, basePath }: { sp: CatalogSearchParams; basePath: "/" | "/catalogue" }) {
  const [viewer, locale, t] = await Promise.all([
    getViewerForPage(),
    getLocale() as Promise<Locale>,
    getTranslations("catalog"),
  ]);

  const canOrder = can(viewer, "orders.create");
  const showPrices = can(viewer, "prices.view");
  const catRaw = one(sp.cat);
  const mine = catRaw === "deja" && !!viewer;
  const categoryId = catRaw && /^\d+$/.test(catRaw) ? Number(catRaw) : null;
  const q = (one(sp.q) ?? "").trim().slice(0, 100);
  const tri = one(sp.tri);
  const sort: CatalogSort = tri === "ref" ? "ref" : tri === "populaires" && viewer ? "populaires" : "nom";
  const page = Math.max(1, Math.min(1000, Number(one(sp.page)) || 1));

  const { products, total, categories } = await getCatalogPage(viewer, locale, { categoryId, mine, q, sort, page });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const href = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const cur: Record<string, string | null> = {
      q: q || null,
      cat: catRaw ?? null,
      tri: tri ?? null,
      page: null,
      ...patch,
    };
    for (const [k, v] of Object.entries(cur)) if (v) next.set(k, v);
    const s = next.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  const chips: { key: string; label: string; href: string; active: boolean }[] = [
    { key: "all", label: t("all"), href: href({ cat: null }), active: !catRaw },
    ...(viewer && canOrder ? [{ key: "deja", label: t("mine"), href: href({ cat: "deja" }), active: mine }] : []),
    ...categories
      .filter((c) => c.parentId == null)
      .map((c) => ({
        key: String(c.id),
        label: c.name,
        href: href({ cat: String(c.id) }),
        active: categoryId === c.id,
      })),
  ];

  return (
    <main className="mx-auto max-w-[1200px] px-3 pt-6 sm:px-6 md:pt-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[28px] leading-tight font-bold md:text-[32px]">{t("title")}</h1>
          <p className="mt-1 mb-0 text-muted">{canOrder ? t("intro") : t("introVisitor")}</p>
        </div>
        <SortSelect value={sort} allowPopular={!!viewer && canOrder} basePath={basePath} />
      </div>

      <nav
        aria-label={t("categories")}
        className="mt-5 mb-3 flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible"
      >
        {chips.map((c) => (
          <Link
            key={c.key}
            href={c.href}
            aria-current={c.active ? "page" : undefined}
            className={cn(
              "flex h-12 flex-none items-center rounded-3xl border-2 px-[18px] font-semibold whitespace-nowrap no-underline",
              c.active
                ? "border-ink bg-ink text-white hover:text-white"
                : "border-line bg-surface text-ink hover:border-gray-400 hover:text-ink",
            )}
          >
            {c.label}
          </Link>
        ))}
      </nav>

      {q ? (
        <p className="mt-0 mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <strong>{t("searchResults", { q })}</strong>
          <Link href={href({ q: null })} className="font-semibold">
            {t("clearSearch")}
          </Link>
        </p>
      ) : null}

      {canOrder ? (
        <p className="mt-0 mb-3.5 hidden text-[16px] text-muted md:block">
          {t.rich("tip", { strong: (c) => <strong className="text-ink">{c}</strong> })}
        </p>
      ) : null}

      {products.length === 0 ? (
        <p className="rounded-[14px] border border-line bg-surface p-6 text-center text-muted">
          {mine && !q ? t("emptyMine") : t("empty")}
        </p>
      ) : (
        <QuickOrderList products={products} mode={{ showPrices, canOrder, visitor: !viewer }} />
      )}

      <Pagination page={page} pages={pages} hrefFor={(n) => href({ page: n > 1 ? String(n) : null })} />

      {canOrder ? <QuickOrderBar /> : <div className="h-4" />}
    </main>
  );
}
