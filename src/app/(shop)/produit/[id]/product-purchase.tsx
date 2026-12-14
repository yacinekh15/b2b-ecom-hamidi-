"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import type { CatalogProduct } from "@/lib/catalog-types";
import { defaultFormat, perLabel, pluralUnit, unitsText } from "@/lib/catalog-text";
import { formatMoney } from "@/lib/format";
import { useCart } from "@/lib/order-store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { QtyStepper } from "@/components/catalog/qty-stepper";

export function ProductPurchase({ product: p, canOrder }: { product: CatalogProduct; canOrder: boolean }) {
  const t = useTranslations("product");
  const tc = useTranslations("catalog");
  const locale = useLocale() as Locale;
  const { add } = useCart();
  const [formatId, setFormatId] = useState(defaultFormat(p.formats).id);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const format = p.formats.find((f) => f.id === formatId)!;
  const per = perLabel(p, format, locale);

  return (
    <div className="flex flex-col gap-[18px] rounded-[14px] border border-line bg-surface p-5 sm:p-6">
      <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
        <legend className="mb-2.5 font-semibold">{t("step1")}</legend>
        {p.formats.map((f) => {
          const chosen = f.id === formatId;
          const perItem = f.price != null && f.units > 1 ? f.price / f.units : null;
          return (
            <label
              key={f.id}
              className={cn(
                "flex min-h-16 cursor-pointer items-center gap-3.5 rounded-xl border-2 px-4 py-2.5",
                chosen ? "border-primary bg-primary-tint" : "border-line hover:border-gray-400",
                !f.inStock && "cursor-not-allowed opacity-70",
              )}
            >
              <input
                type="radio"
                name="format"
                value={f.id}
                checked={chosen}
                disabled={!f.inStock}
                onChange={() => {
                  setFormatId(f.id);
                  setAdded(false);
                }}
                className="m-0 size-6 accent-primary"
              />
              <span className="flex-1">
                <strong>{f.label}</strong>
                <br />
                <span className="text-[16px] text-muted">
                  {unitsText(p.unit, f.units, locale)}
                  {perItem != null ? " · " + t("perItem", { price: formatMoney(perItem, locale), unit: p.unit }) : ""}
                </span>
              </span>
              {!f.inStock ? (
                <strong className="text-red-800">{tc("outOfStock")}</strong>
              ) : f.price != null ? (
                <span className="text-end">
                  <strong className="num text-[20px]">{formatMoney(f.price, locale)}</strong>
                  {f.basePrice != null ? (
                    <span className="block text-[14px]">
                      <s className="num text-gray-500">{formatMoney(f.basePrice, locale)}</s>{" "}
                      <span className="font-bold text-green-800">{tc("yourPrice")}</span>
                    </span>
                  ) : null}
                </span>
              ) : null}
            </label>
          );
        })}
      </fieldset>

      {canOrder && format.inStock ? (
        <>
          <div className="flex flex-col gap-2">
            <label htmlFor="qty" className="font-semibold">
              {t("step2", { unit: pluralUnit(per, 2, locale) })}
            </label>
            <QtyStepper
              id="qty"
              size="lg"
              value={qty}
              onChange={(n) => {
                setQty(n);
                setAdded(false);
              }}
              label={tc("qtyOf", { name: p.name })}
              active={qty > 0}
            />
            {format.price != null && qty > 0 ? (
              <span className="text-muted">
                {t.rich("subtotal", {
                  amount: formatMoney(qty * format.price, locale),
                  units: unitsText(p.unit, qty * format.units, locale),
                  strong: (c) => <strong className="num text-ink">{c}</strong>,
                })}
              </span>
            ) : null}
          </div>
          <Button
            size="xl"
            disabled={qty <= 0}
            onClick={() => {
              add([{ productId: p.id, packagingId: format.id, qty }]);
              setAdded(true);
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            {t("add")}
          </Button>
          {added ? (
            <p
              role="status"
              className="m-0 flex flex-wrap items-center gap-x-3 rounded-[10px] bg-green-100 px-4 py-3 font-semibold text-green-900"
            >
              {t("addedOk")}
              <Link href="/commande">{t("seeOrder")}</Link>
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
