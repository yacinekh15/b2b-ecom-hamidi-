/** Today's date in Algiers as YYYY-MM-DD. */
export function algiersToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers" }).format(now);
}

/**
 * Days a client can pick for delivery: the next 10 days from tomorrow,
 * without Fridays (weekly day off). Values are YYYY-MM-DD.
 */
export function deliveryDayOptions(now = new Date(), count = 10): { value: string; weekday: number }[] {
  const [y, m, d] = algiersToday(now).split("-").map(Number);
  const out: { value: string; weekday: number }[] = [];
  for (let i = 1; out.length < count && i < 30; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    if (day.getUTCDay() === 5) continue; // Friday
    out.push({ value: day.toISOString().slice(0, 10), weekday: day.getUTCDay() });
  }
  return out;
}

/** "Samedi 19/12" / "السبت 19/12" for a YYYY-MM-DD value. */
export function formatDeliveryDay(value: string, locale: "fr" | "ar", withYear = false) {
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const weekday = new Intl.DateTimeFormat(locale === "ar" ? "ar-DZ-u-nu-latn" : "fr-FR", {
    weekday: "long",
    timeZone: "UTC",
  }).format(date);
  const dd = String(d).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  const label = `${locale === "fr" ? weekday.charAt(0).toUpperCase() + weekday.slice(1) : weekday} ${dd}/${mm}`;
  return withYear ? `${label}/${y}` : label;
}
