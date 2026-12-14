import type { Locale } from "@/i18n/config";
import type { CatalogFormat, CatalogProduct } from "./catalog-types";
import { formatInt } from "./format";

/** "bouteille" → "bouteilles" (French only; Arabic keeps the word). */
export function pluralUnit(unit: string, n: number, locale: Locale) {
  if (locale === "ar" || n <= 1 || /[sxz]$/i.test(unit)) return unit;
  return unit + "s";
}

/** "24 bouteilles" */
export function unitsText(unit: string, n: number, locale: Locale) {
  return `${formatInt(n)} ${pluralUnit(unit, n, locale)}`;
}

/** What one "piece" of a format is called: "/ carton", "/ bouteille". */
export function perLabel(
  product: Pick<CatalogProduct, "unit">,
  format: Pick<CatalogFormat, "label" | "units">,
  locale: Locale,
) {
  if (format.units === 1) return product.unit;
  const first = format.label.trim().split(/\s+/)[0] ?? format.label;
  return locale === "ar" ? first : first.toLocaleLowerCase("fr");
}

/** "Carton de 3" → "carton de 3" (for "Vendu uniquement par carton de 3"). */
export function lowerFirst(s: string, locale: Locale) {
  if (locale === "ar" || !s) return s;
  return s.charAt(0).toLocaleLowerCase("fr") + s.slice(1);
}

/** Default format: the largest one in stock, else the largest one. */
export function defaultFormat(formats: CatalogFormat[]) {
  const inStock = formats.filter((f) => f.inStock);
  return (inStock.length ? inStock : formats)[(inStock.length ? inStock : formats).length - 1];
}
