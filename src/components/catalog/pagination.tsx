import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

/** Numbered pages; hrefFor builds the URL of a page. */
export async function Pagination({
  page,
  pages,
  hrefFor,
}: {
  page: number;
  pages: number;
  hrefFor: (n: number) => string;
}) {
  if (pages <= 1) return null;
  const t = await getTranslations("catalog");
  const nums = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const list = [...nums].sort((a, b) => a - b);
  const box = "flex h-12 items-center rounded-[10px] no-underline";
  return (
    <nav aria-label={t("pages")} className="my-6 flex flex-wrap justify-center gap-2">
      {page > 1 ? (
        <Link
          href={hrefFor(page - 1)}
          className={cn(box, "border-2 border-line bg-surface px-[18px] text-ink hover:text-ink")}
        >
          {t("prev")}
        </Link>
      ) : null}
      {list.map((n, i) => (
        <span key={n} className="flex gap-2">
          {i > 0 && n - list[i - 1] > 1 ? <span className="flex h-12 items-center px-1 text-muted">…</span> : null}
          <Link
            href={hrefFor(n)}
            aria-label={t("pageN", { n })}
            aria-current={n === page ? "page" : undefined}
            className={cn(
              box,
              "w-12 justify-center",
              n === page
                ? "bg-primary font-bold text-white hover:text-white"
                : "border-2 border-line bg-surface text-ink hover:text-ink",
            )}
          >
            {n}
          </Link>
        </span>
      ))}
      {page < pages ? (
        <Link
          href={hrefFor(page + 1)}
          className={cn(box, "border-2 border-line bg-surface px-[18px] text-ink hover:text-ink")}
        >
          {t("next")}
        </Link>
      ) : null}
    </nav>
  );
}
