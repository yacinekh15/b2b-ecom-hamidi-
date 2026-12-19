"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import type { CatalogFormat, CatalogProduct } from "@/lib/catalog-types";
import { defaultFormat, lowerFirst, perLabel, unitsText } from "@/lib/catalog-text";
import { formatAmount, formatMoney } from "@/lib/format";
import { useCart, useDraft } from "@/lib/order-store";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Gallery } from "./gallery";
import { ProductThumb } from "./product-thumb";
import { QtyStepper } from "./qty-stepper";

export type QuickOrderMode = {
  /** prices were loaded (viewer has prices.view) */
  showPrices: boolean;
  /** quantities + bottom bar (viewer has orders.create) */
  canOrder: boolean;
  /** visitor: "Se connecter pour voir le prix et commander" */
  visitor: boolean;
};

function LockIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function QuickOrderList({
  products,
  mode,
  scope = "",
}: {
  products: CatalogProduct[];
  mode: QuickOrderMode;
  /** separate draft, e.g. "phone:<client id>" for a staff phone order */
  scope?: string;
}) {
  const t = useTranslations("catalog");
  const [open, setOpen] = useState<number | null>(null);
  const { draft, setQty, setFormat } = useDraft(scope);

  return (
    <>
      <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
        <div className="hidden items-center gap-4 border-b border-line bg-gray-50 px-5 py-3 text-[15px] font-semibold text-gray-700 md:flex">
          <span className="flex-[1_1_320px]">{t("colProduct")}</span>
          {mode.showPrices ? <span className="w-[140px] text-end">{t("colPrice")}</span> : null}
          {mode.canOrder ? (
            <>
              <span className="w-[168px] text-center">{t("colQty")}</span>
              <span className="w-[140px] text-end">{t("colSubtotal")}</span>
            </>
          ) : null}
        </div>
        {products.map((p) => {
          const chosenId = draft.formats[p.id];
          const format = p.formats.find((f) => f.id === chosenId) ?? defaultFormat(p.formats);
          const item = draft.items[p.id];
          const qty = item && item.packagingId === format.id ? item.qty : 0;
          return (
            <QuickOrderRow
              key={p.id}
              product={p}
              format={format}
              qty={qty}
              mode={mode}
              open={open === p.id}
              onToggle={() => setOpen(open === p.id ? null : p.id)}
              onFormat={(f) => setFormat(p.id, f.id, f.price)}
              onQty={(n) => setQty(p.id, format.id, n, format.price)}
            />
          );
        })}
      </div>
    </>
  );
}

function PriceBlock({ product, format, locale }: { product: CatalogProduct; format: CatalogFormat; locale: Locale }) {
  const t = useTranslations("catalog");
  if (format.price == null) return null;
  return (
    <>
      <strong className="num text-[19px]">{formatMoney(format.price, locale)}</strong>
      <div className="text-[15px] text-muted">{t("per", { unit: perLabel(product, format, locale) })}</div>
      {format.basePrice != null ? (
        <div className="text-[14px]">
          <s
            className="num text-gray-500"
            aria-label={t("normalPrice", { price: formatMoney(format.basePrice, locale) })}
          >
            {formatAmount(format.basePrice)}
          </s>{" "}
          <span className="font-bold text-green-800">{t("yourPrice")}</span>
        </div>
      ) : null}
    </>
  );
}

function DetailsToggle({
  open,
  panelId,
  onToggle,
  className,
}: {
  open: boolean;
  panelId: string;
  onToggle: () => void;
  className?: string;
}) {
  const t = useTranslations("catalog");
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={panelId}
      className={cn(
        "ms-auto flex h-11 flex-none items-center gap-1.5 rounded-[10px] border-2 border-primary-border bg-surface px-3.5 text-[16px] font-semibold text-primary hover:bg-primary-tint",
        className,
      )}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      {open ? t("hide") : t("details")}
    </button>
  );
}

function QuickOrderRow({
  product: p,
  format,
  qty,
  mode,
  open,
  onToggle,
  onFormat,
  onQty,
}: {
  product: CatalogProduct;
  format: CatalogFormat;
  qty: number;
  mode: QuickOrderMode;
  open: boolean;
  onToggle: () => void;
  onFormat: (f: CatalogFormat) => void;
  onQty: (n: number) => void;
}) {
  const t = useTranslations("catalog");
  const locale = useLocale() as Locale;
  const single = p.formats.length === 1;
  const on = qty > 0 && format.inStock;
  const href = `/produit/${p.id}`;
  const panelId = `details-${p.id}`;
  const sub = on && format.price != null ? formatMoney(qty * format.price, locale) : "—";
  const eq = on && format.units > 1 ? t("equals", { units: unitsText(p.unit, qty * format.units, locale) }) : "";

  const stepperOrOut = format.inStock ? (
    <QtyStepper value={qty} onChange={onQty} label={t("qtyOf", { name: p.name })} active={on} />
  ) : (
    <span className="flex h-[52px] items-center rounded-[10px] border-2 border-red-300 bg-red-50 px-3.5 font-bold text-red-800">
      {t("outOfStock")}
    </span>
  );

  return (
    <div className="border-b border-gray-200 last:border-b-0" data-product-row={p.sku ?? p.id}>
      <div
        className={cn(
          "flex flex-wrap items-center gap-x-4 gap-y-3 px-3.5 py-3 md:px-5",
          on
            ? "bg-primary-tint shadow-[inset_4px_0_0_var(--color-primary)] rtl:shadow-[inset_-4px_0_0_var(--color-primary)]"
            : "bg-surface",
        )}
      >
        {/* Product: photo, name, reference, formats */}
        <div className="flex min-w-0 flex-[1_1_320px] items-center gap-3.5">
          <Link href={href} tabIndex={-1} aria-hidden="true" className="flex-none">
            <ProductThumb src={p.thumbs[0]} alt="" size={64} className="max-md:size-14!" />
          </Link>
          <div className="min-w-0 flex-1">
            <Link
              href={href}
              className="text-[19px] leading-tight font-bold text-ink no-underline hover:text-primary hover:underline"
            >
              {p.name}
            </Link>
            {p.sku ? <div className="text-[16px] text-muted">{t("ref", { sku: p.sku })}</div> : null}
            {single ? (
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1.5 text-[15px] font-semibold text-amber-800">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8" />
                </svg>
                {t("onlyBy", { label: lowerFirst(p.formats[0].label, locale) })}
                {!p.formats[0].inStock ? t("outSuffix") : ""}
              </div>
            ) : (
              <div role="radiogroup" aria-label={t("formatGroup")} className="mt-1.5 flex flex-wrap gap-1.5">
                {p.formats.map((f) => {
                  const chosen = f.id === format.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      onClick={() => onFormat(f)}
                      className={cn(
                        "min-h-10 rounded-lg border-2 px-3 text-[15px] font-semibold",
                        chosen
                          ? "border-primary bg-primary text-white"
                          : "border-line bg-surface text-ink hover:border-gray-400",
                        !f.inStock && !chosen && "text-gray-500",
                      )}
                    >
                      {f.label}
                      {!f.inStock ? t("outSuffix") : ""}
                    </button>
                  );
                })}
              </div>
            )}
            {/* Phone: price under the name (PhoneOrder.dc.html) */}
            {mode.showPrices && format.price != null ? (
              <div className="mt-1 text-[15px] text-muted md:hidden">
                {t("per", { unit: perLabel(p, format, locale) })} ·{" "}
                <strong className="num text-ink">{formatMoney(format.price, locale)}</strong>
                {format.basePrice != null ? (
                  <>
                    {" "}
                    <s className="num text-gray-600">{formatAmount(format.basePrice)}</s>{" "}
                    <span className="font-bold text-green-800">{t("yourPrice")}</span>
                  </>
                ) : null}
              </div>
            ) : null}
            <DetailsToggle open={open} panelId={panelId} onToggle={onToggle} className="mt-2 h-10 md:hidden" />
          </div>
          <DetailsToggle open={open} panelId={panelId} onToggle={onToggle} className="max-md:hidden" />
        </div>

        {/* Desktop columns */}
        {mode.showPrices ? (
          <div className="hidden w-[140px] text-end md:block">
            <PriceBlock product={p} format={format} locale={locale} />
          </div>
        ) : null}
        {mode.canOrder ? (
          <>
            {/* One stepper only: phone = subtotal + stepper on one line, desktop = two columns */}
            <div className="flex w-full flex-row-reverse items-center justify-between gap-2.5 md:contents">
              <div className="flex md:w-[168px] md:justify-center">{stepperOrOut}</div>
              <div className="md:w-[140px] md:text-end">
                <div className={cn("num text-[16px] font-bold md:text-[19px]", on ? "text-ink" : "text-gray-400")}>
                  {sub}
                </div>
                {eq ? <div className="text-[14px] text-muted md:text-[15px]">{eq}</div> : null}
              </div>
            </div>
          </>
        ) : null}
        {mode.visitor ? (
          <Link
            href={`/connexion?suivant=${encodeURIComponent("/")}`}
            className="flex h-[52px] w-full max-w-[468px] items-center justify-center gap-2 rounded-[10px] border-2 border-primary px-3 text-center font-semibold text-primary no-underline hover:bg-primary-tint md:w-[468px]"
          >
            <LockIcon />
            {t("loginToSee")}
          </Link>
        ) : null}
      </div>

      {open ? (
        <div id={panelId} className="flex flex-wrap items-start gap-6 border-t border-gray-200 bg-gray-50 p-4 md:p-5">
          <div className="min-w-0 flex-[0_1_340px]">
            <Gallery images={p.images} thumbs={p.thumbs} name={p.name} />
          </div>
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5">
            <h3 className="m-0 text-[24px] leading-tight font-bold">{p.name}</h3>
            {p.description ? <p className="m-0 whitespace-pre-line text-gray-700">{p.description}</p> : null}
            <dl className="m-0 grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-x-4 gap-y-2">
              {p.sku ? (
                <>
                  <dt className="text-muted">{t("reference")}</dt>
                  <dd className="m-0 font-semibold">{p.sku}</dd>
                </>
              ) : null}
              {p.categoryName ? (
                <>
                  <dt className="text-muted">{t("category")}</dt>
                  <dd className="m-0 font-semibold">{p.categoryName}</dd>
                </>
              ) : null}
            </dl>
            <div>
              <div className="mb-2 font-bold">{t("formats")}</div>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {p.formats.map((f) => (
                  <li
                    key={f.id}
                    className={cn(
                      "flex flex-wrap justify-between gap-x-4 gap-y-1.5 rounded-[10px] border-2 bg-surface px-3.5 py-2.5",
                      f.id === format.id ? "border-primary" : "border-line",
                    )}
                  >
                    <span>
                      <strong>{f.label}</strong>{" "}
                      <span className="text-muted">
                        · {t("contains", { units: unitsText(p.unit, f.units, locale) })}
                      </span>
                    </span>
                    <strong className={cn(!f.inStock && "text-red-800")}>
                      {!f.inStock
                        ? t("outOfStock")
                        : f.price != null
                          ? formatMoney(f.price, locale)
                          : mode.visitor
                            ? t("priceAfterLogin")
                            : null}
                    </strong>
                  </li>
                ))}
              </ul>
              {single ? (
                <p className="mt-2 mb-0 text-[16px] text-amber-800">
                  {t("onlyByLong", { label: lowerFirst(p.formats[0].label, locale) })}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link href={href} className={buttonClasses("secondary", "md", "text-ink hover:text-ink")}>
                {t("fullSheet")}
              </Link>
              <Button variant="ghost" onClick={onToggle}>
                {t("close")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Sticky bar: count, total, reset, add everything to the cart. */
export function QuickOrderBar() {
  const t = useTranslations("catalog");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { draft, clear, ready } = useDraft();
  const { add } = useCart();
  const items = Object.entries(draft.items).filter(([, it]) => it.qty > 0);
  const total = items.reduce((s, [, it]) => s + (it.price ?? 0) * it.qty, 0);
  const count = items.length;

  if (!ready) return null;

  return (
    <div className="sticky bottom-0 z-10 pb-3 md:pb-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border-2 border-primary bg-surface px-3 py-2.5 shadow-[0_-4px_16px_rgb(17_24_39/0.08)] md:gap-x-6 md:px-5 md:py-3.5">
        <div className="min-w-0 flex-1" aria-live="polite">
          <div className="text-[15px] text-muted md:text-[16px]">{t("chosen", { count })}</div>
          <div className="num text-[20px] font-bold md:text-[26px]">
            {t("total", { amount: formatMoney(total, locale) })}
          </div>
        </div>
        <ConfirmDialog
          trigger={(openDialog) => (
            <Button
              variant="secondary"
              size="lg"
              disabled={count === 0}
              onClick={openDialog}
              className={cn(
                "max-md:order-last max-md:h-10 max-md:w-full max-md:border-transparent max-md:text-[16px] max-md:underline",
                count === 0 && "max-md:hidden",
              )}
            >
              {t("reset")}
            </Button>
          )}
          title={t("resetConfirm")}
          confirmLabel={t("resetYes")}
          cancelLabel={t("resetNo")}
          onConfirm={() => clear()}
        />
        <Button
          size="xl"
          className="max-md:h-14 max-md:px-5"
          disabled={count === 0}
          onClick={() => {
            add(
              items.map(([productId, it]) => ({
                productId: Number(productId),
                packagingId: it.packagingId,
                qty: it.qty,
              })),
            );
            clear();
            router.push("/commande");
          }}
        >
          <span className="max-md:hidden">{t("addAll")}</span>
          <span className="md:hidden">{t("addShort")}</span>
        </Button>
      </div>
    </div>
  );
}
