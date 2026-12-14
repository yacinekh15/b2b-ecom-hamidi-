"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { searchSuggestions, type Suggestion } from "@/app/actions/search";
import { formatMoney } from "@/lib/format";
import { buttonClasses } from "@/components/ui/button";
import { ProductThumb } from "@/components/catalog/product-thumb";
import { cn } from "@/lib/utils";

export function HeaderSearch() {
  const t = useTranslations("search");
  const th = useTranslations("header");
  const tc = useTranslations("catalog");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const params = useSearchParams();
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  const [value, setValue] = useState(params.get("q") ?? "");
  const [results, setResults] = useState<Suggestion[]>([]);
  const [rawHint, setHint] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searchedFor, setSearchedFor] = useState("");
  const [pending, start] = useTransition();
  const seq = useRef(0);

  // Debounced suggestions (~250 ms)
  useEffect(() => {
    const q = value.trim();
    const n = ++seq.current;
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      start(async () => {
        const res = await searchSuggestions(q);
        if (n !== seq.current) return; // a newer search started
        setResults(res.items);
        setHint(res.hint);
        setSearchedFor(q);
        setActive(-1);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [value]);

  // Close when clicking outside
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // Queries under 2 characters show nothing (no state reset needed in the effect)
  const longEnough = value.trim().length >= 2;
  const items = longEnough ? results : [];
  const hint = longEnough ? rawHint : null;

  const showAll = () => {
    setOpen(false);
    const q = value.trim();
    router.push(q ? `/?q=${encodeURIComponent(q)}` : "/");
  };

  const showList = open && value.trim().length >= 2 && (items.length > 0 || (!pending && searchedFor === value.trim()));

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter" && active >= 0 && open) {
      e.preventDefault();
      setOpen(false);
      router.push(`/produit/${items[active].id}`);
    }
  }

  return (
    <div ref={boxRef} className="relative min-w-0 flex-[1_1_360px] max-lg:order-last max-lg:basis-full">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          showAll();
        }}
      >
        <label htmlFor="q" className="sr-only">
          {t("label")}
        </label>
        <input
          id="q"
          name="q"
          type="search"
          dir="auto"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          value={value}
          placeholder={th("searchPlaceholder")}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className={cn(
            "h-[52px] min-w-0 flex-1 rounded-[10px] border-2 bg-surface px-4",
            showList ? "border-primary" : "border-line-strong",
          )}
        />
        <button type="submit" className={buttonClasses("primary", "lg", "shrink-0 px-4")}>
          {t("label")}
        </button>
      </form>

      {showList ? (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border-2 border-line bg-surface shadow-lg">
          {hint ? (
            <div className="bg-amber-50 px-4 py-2.5 text-[16px] text-amber-800">{t("didYouMean", { word: hint })}</div>
          ) : null}
          <div id={listId} role="listbox" aria-label={t("suggestions")}>
            {items.map((r, i) => (
              <Link
                key={r.id}
                id={`${listId}-${i}`}
                href={`/produit/${r.id}`}
                role="option"
                aria-selected={i === active}
                onClick={() => setOpen(false)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "flex items-center gap-3.5 border-t border-gray-200 px-4 py-3 text-ink no-underline first:border-t-0 hover:text-ink",
                  i === active || (active < 0 && i === 0) ? "bg-primary-tint" : "bg-surface",
                )}
              >
                <ProductThumb src={r.image ?? undefined} alt="" size={52} />
                <span className="min-w-0 flex-1">
                  <strong className="text-[18px]">{r.name}</strong>
                  <br />
                  <span className="text-[15px] text-muted">
                    {r.sku ? tc("ref", { sku: r.sku }) + " · " : ""}
                    <span dir="auto" lang={locale === "ar" ? "fr" : "ar"}>
                      {r.altName}
                    </span>
                  </span>
                </span>
                {r.fromPrice != null ? (
                  <span className="num font-bold">{t("from", { price: formatMoney(r.fromPrice, locale) })}</span>
                ) : null}
              </Link>
            ))}
          </div>
          {items.length === 0 ? <p className="m-0 px-4 py-3 text-muted">{t("none", { q: value.trim() })}</p> : null}
          <button
            type="button"
            onClick={showAll}
            className="block w-full border-t border-gray-200 bg-gray-50 px-4 py-3 text-start font-semibold text-primary hover:bg-gray-100"
          >
            {t("seeAll")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
