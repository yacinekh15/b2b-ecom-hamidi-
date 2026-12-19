"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { getCartProducts, placeOrder, saveOrderEdit } from "@/app/actions/orders";
import type { CatalogFormat, CatalogProduct } from "@/lib/catalog-types";
import { perLabel, unitsText } from "@/lib/catalog-text";
import { formatDeliveryDay } from "@/lib/delivery";
import { formatAmount, formatMoney } from "@/lib/format";
import { useCart, type EditingOrder } from "@/lib/order-store";
import { cn } from "@/lib/utils";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Select, Textarea } from "@/components/ui/input";
import { ProductThumb } from "@/components/catalog/product-thumb";
import { QtyStepper } from "@/components/catalog/qty-stepper";

type Line = {
  packagingId: number;
  productId: number;
  qty: number;
  product?: CatalogProduct;
  format?: CatalogFormat;
  /** product or format no longer sold */
  gone: boolean;
};

export function CartView({
  minOrder,
  defaultAddress,
  days,
  showPrices,
  enforceMinimum,
}: {
  minOrder: number;
  defaultAddress: string;
  /** offered delivery days, YYYY-MM-DD */
  days: string[];
  showPrices: boolean;
  /** clients must reach the minimum; staff may go below */
  enforceMinimum: boolean;
}) {
  const t = useTranslations("cart");
  const locale = useLocale() as Locale;
  const { cart, setQty, remove, ready, editing } = useCart();
  const [products, setProducts] = useState<Map<number, CatalogProduct> | null>(null);
  const [, startLoad] = useTransition();

  const productIds = useMemo(
    () => [...new Set(Object.values(cart.lines).map((l) => l.productId))].sort((a, b) => a - b),
    [cart.lines],
  );
  const idsKey = productIds.join(",");

  // Load names, formats and prices from the server for the products in the cart
  useEffect(() => {
    if (!ready) return;
    let stale = false;
    startLoad(async () => {
      const list = idsKey ? await getCartProducts(idsKey.split(",").map(Number)) : [];
      if (!stale) setProducts(new Map(list.map((p) => [p.id, p])));
    });
    return () => {
      stale = true;
    };
  }, [idsKey, ready]);

  const lines: Line[] = Object.entries(cart.lines).map(([pid, l]) => {
    const product = products?.get(l.productId);
    const format = product?.formats.find((f) => f.id === Number(pid));
    return {
      packagingId: Number(pid),
      productId: l.productId,
      qty: l.qty,
      product,
      format,
      gone: !!products && !format,
    };
  });

  if (!ready || (lines.length > 0 && !products)) {
    return <p className="text-muted">{t("loading")}</p>;
  }

  const blocked = lines.filter((l) => l.gone || (l.format && !l.format.inStock));
  const total = lines.reduce((s, l) => s + (l.format?.price ?? 0) * l.qty, 0);

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="m-0 text-[30px] leading-tight font-bold md:text-[32px]">
          {editing ? t("editTitle", { number: editing.number }) : t("title")}
        </h1>
        {editing ? (
          <Alert tone="info" className="mt-3">
            {t("editBanner", { number: editing.number })}
          </Alert>
        ) : (
          <p className="mt-1.5 mb-0 text-muted">{t("intro")}</p>
        )}
      </header>

      {lines.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-[14px] border border-line bg-surface p-6">
          <p className="m-0 text-[20px] font-bold">{t("empty")}</p>
          <p className="m-0 text-muted">{t("emptyHint")}</p>
          <Link href="/" className={buttonClasses("primary", "lg", "text-white hover:text-white")}>
            {t("goCatalog")}
          </Link>
          {editing ? <AbandonEdit editing={editing} /> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-3">
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {lines.map((l) => (
                <CartLineRow
                  key={l.packagingId}
                  line={l}
                  locale={locale}
                  showPrices={showPrices}
                  onQty={(n) => setQty(l.packagingId, n)}
                  onRemove={() => remove(l.packagingId)}
                />
              ))}
            </ul>
            <Link href="/" className="self-start py-2 font-semibold no-underline hover:underline">
              {t("addMore")}
            </Link>
          </div>

          <Summary
            key={editing?.orderId ?? "new"}
            editing={editing}
            count={lines.length}
            total={total}
            minOrder={minOrder}
            showPrices={showPrices}
            enforceMinimum={enforceMinimum}
            blocked={blocked.length > 0}
            defaultAddress={defaultAddress}
            days={days}
            items={lines.map((l) => ({ packagingId: l.packagingId, qty: l.qty }))}
          />
        </div>
      )}
    </div>
  );
}

function CartLineRow({
  line: l,
  locale,
  showPrices,
  onQty,
  onRemove,
}: {
  line: Line;
  locale: Locale;
  showPrices: boolean;
  onQty: (n: number) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("cart");
  const tc = useTranslations("catalog");
  const p = l.product;
  const f = l.format;
  const out = !!f && !f.inStock;
  const name = p?.name ?? "—";

  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[14px] border bg-surface p-3.5 md:p-4",
        l.gone || out ? "border-red-300" : "border-line",
      )}
      data-cart-line={p?.sku ?? l.packagingId}
    >
      <div className="flex min-w-0 flex-[1_1_300px] items-center gap-4">
        {p ? (
          <Link href={`/produit/${p.id}`} tabIndex={-1} aria-hidden="true" className="flex-none">
            <ProductThumb src={p.thumbs[0]} alt="" size={80} className="max-md:size-16!" />
          </Link>
        ) : (
          <ProductThumb alt="" size={80} className="max-md:size-16!" />
        )}
        <div className="min-w-0">
          {p ? (
            <Link
              href={`/produit/${p.id}`}
              className="text-[19px] leading-tight font-bold text-ink no-underline hover:text-primary hover:underline"
            >
              {name}
            </Link>
          ) : (
            <span className="text-[19px] font-bold">{name}</span>
          )}
          {p && f ? (
            <div className="text-[16px] text-muted">
              {p.sku ? t("ref", { sku: p.sku }) + " · " : ""}
              <strong className="text-ink">{t("format", { format: f.label })}</strong>
              {f.units > 1 ? ` (${unitsText(p.unit, f.units, locale)})` : ""}
            </div>
          ) : null}
          {showPrices && p && f && f.price != null ? (
            <div className="text-[16px] text-muted">
              <span className="num">{formatMoney(f.price, locale)}</span> {tc("per", { unit: perLabel(p, f, locale) })}
              {f.basePrice != null ? (
                <>
                  {" "}
                  <s className="num text-gray-600">{formatAmount(f.basePrice)}</s>{" "}
                  <span className="font-bold text-green-800">{tc("yourPrice")}</span>
                </>
              ) : null}
            </div>
          ) : null}
          {l.gone ? <p className="m-0 mt-1 font-semibold text-red-800">{t("gone")}</p> : null}
          {out ? <p className="m-0 mt-1 font-semibold text-red-800">{t("outOfStock")}</p> : null}
        </div>
      </div>

      <div className="flex items-center gap-5 max-md:w-full max-md:justify-between">
        <div className="flex flex-col items-center gap-1">
          {!l.gone && !out ? <QtyStepper value={l.qty} onChange={onQty} label={tc("qtyOf", { name })} active /> : null}
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("removeLabel", { name })}
            className="min-h-10 px-2 text-[16px] text-red-700 underline hover:text-red-900"
          >
            {t("remove")}
          </button>
        </div>
        {showPrices ? (
          <div className="num min-w-[130px] text-end text-[19px] font-bold">
            {f?.price != null && !l.gone ? formatMoney(f.price * l.qty, locale) : "—"}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function Summary({
  editing,
  count,
  total,
  minOrder,
  showPrices,
  enforceMinimum,
  blocked,
  defaultAddress,
  days,
  items,
}: {
  editing: EditingOrder | null;
  count: number;
  total: number;
  minOrder: number;
  showPrices: boolean;
  enforceMinimum: boolean;
  blocked: boolean;
  defaultAddress: string;
  days: string[];
  items: { packagingId: number; qty: number }[];
}) {
  const t = useTranslations("cart");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { clear } = useCart();
  const [address, setAddress] = useState(editing ? editing.address : defaultAddress);
  const [date, setDate] = useState(editing?.date ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const missing = Math.max(0, minOrder - total);
  const belowMin = showPrices && enforceMinimum && missing > 0;
  // keep a day saved on the order even if it is no longer offered
  const dayOptions = date && !days.includes(date) ? [date, ...days] : days;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const input = { items, note, address, date };
      const res = editing ? await saveOrderEdit(editing.orderId, input) : await placeOrder(input);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push(`/mes-commandes?${editing ? "modifiee" : "envoyee"}=${encodeURIComponent(res.number)}`);
      clear();
    });
  }

  return (
    <form
      onSubmit={submit}
      aria-labelledby="summary-title"
      className="flex w-full flex-col gap-4 rounded-[14px] border-2 border-primary bg-surface p-5 md:sticky md:top-4 md:w-[370px] md:flex-none md:p-6"
    >
      <h2 id="summary-title" className="m-0 text-[22px] font-bold">
        {t("summary")}
      </h2>
      <div className="flex justify-between border-b border-line pb-3 text-muted">
        <span>{t("products")}</span>
        <span className="num text-ink">{count}</span>
      </div>
      {showPrices ? (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[20px] font-semibold">{t("total")}</span>
            <strong className="num text-[28px]" data-testid="cart-total">
              {formatMoney(total, locale)}
            </strong>
          </div>
          {minOrder > 0 && enforceMinimum ? (
            missing > 0 ? (
              <p className="m-0 flex gap-2 rounded-[10px] bg-amber-100 px-3.5 py-3 text-[16px] font-semibold text-amber-800">
                {t("minMissing", { min: formatMoney(minOrder, locale), missing: formatMoney(missing, locale) })}
              </p>
            ) : (
              <p className="m-0 flex items-start gap-2 rounded-[10px] bg-green-50 px-3.5 py-3 text-[16px] text-green-800">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  aria-hidden="true"
                  className="mt-0.5 flex-none"
                >
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                {t("minOk", { min: formatMoney(minOrder, locale) })}
              </p>
            )
          ) : null}
        </>
      ) : (
        <p className="m-0 text-muted">{t("noPrices")}</p>
      )}

      <Field label={t("address")} htmlFor="address">
        <Textarea id="address" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={500} />
      </Field>
      <Field label={t("day")} htmlFor="day">
        <Select id="day" value={date} onChange={(e) => setDate(e.target.value)}>
          <option value="">{t("asap")}</option>
          {dayOptions.map((d) => (
            <option key={d} value={d}>
              {formatDeliveryDay(d, locale)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={
          <>
            {t("note")} <span className="font-normal text-muted">{t("optional")}</span>
          </>
        }
        htmlFor="note"
      >
        <Textarea
          id="note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("notePlaceholder")}
          maxLength={1000}
        />
      </Field>

      {error ? (
        <p role="alert" className="m-0 rounded-[10px] bg-red-50 px-3.5 py-3 font-semibold text-red-800">
          {error}
        </p>
      ) : null}
      {blocked ? <p className="m-0 font-semibold text-red-800">{t("fixLines")}</p> : null}

      <Button type="submit" size="xl" pending={pending} disabled={blocked || belowMin || count === 0}>
        {editing ? t("save") : t("send")}
      </Button>
      {editing ? <AbandonEdit editing={editing} /> : <p className="m-0 text-[15px] text-muted">{t("sendHint")}</p>}
    </form>
  );
}

function AbandonEdit({ editing }: { editing: EditingOrder }) {
  const t = useTranslations("cart");
  const router = useRouter();
  const { cancelEdit } = useCart();
  return (
    <ConfirmDialog
      trigger={(open) => (
        <Button type="button" variant="secondary" size="lg" onClick={open}>
          {t("abandon")}
        </Button>
      )}
      title={t("abandonConfirm", { number: editing.number })}
      description={t("abandonDesc")}
      confirmLabel={t("abandonYes")}
      cancelLabel={t("abandonNo")}
      onConfirm={() => {
        cancelEdit();
        router.push("/mes-commandes");
      }}
    />
  );
}
