import type { Locale } from "@/i18n/config";

const NBSP = " ";

/** 1380 → "1 380,00" (space thousands, comma decimals, Western digits). */
export function formatAmount(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return (n < 0 ? "-" : "") + grouped + "," + dec;
}

/** 1380 → "1 380,00 DA" (fr) or "1 380,00 دج" (ar). */
export function formatMoney(value: number | string | null | undefined, locale: Locale = "fr") {
  return formatAmount(value) + NBSP + (locale === "ar" ? "دج" : "DA");
}

/** 1000 → "1 000" */
export function formatInt(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** Dates always with Western digits, in Algiers time. */
export function formatDate(
  value: string | Date | null | undefined,
  locale: Locale = "fr",
  opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" },
) {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-DZ-u-nu-latn" : "fr-DZ", {
    timeZone: "Africa/Algiers",
    // 24-hour clock ("14:05"), as is usual in Algeria
    ...(opts.hour ? { hourCycle: "h23" as const } : {}),
    ...opts,
  }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined, locale: Locale = "fr") {
  return formatDate(value, locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
