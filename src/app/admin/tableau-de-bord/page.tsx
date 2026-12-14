import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { can, requirePermission } from "@/lib/auth";
import { formatDate, formatInt, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Stats = {
  pending_orders: number;
  week_orders: number;
  week_total: number;
  active_clients: number;
  top_products: { id: number; name_fr: string; name_ar: string | null; units: number; amount: number }[];
  inactive_clients: {
    id: string;
    company_name: string | null;
    full_name: string | null;
    username: string;
    phone: string | null;
    last_order: string | null;
  }[];
};

function Tile({
  value,
  unit,
  label,
  href,
  tone,
}: {
  value: string;
  unit?: string;
  label: string;
  href?: string;
  tone?: "warn";
}) {
  const body = (
    <>
      <strong className="num block text-[40px] leading-tight font-bold">{value}</strong>
      {unit ? <span className="block text-[20px] font-bold">{unit}</span> : null}
      <span className={cn("mt-1 block text-[17px]", tone === "warn" ? "font-semibold" : "text-gray-700")}>{label}</span>
    </>
  );
  const cls = cn(
    "block min-h-[150px] rounded-[14px] border-2 p-5 no-underline",
    tone === "warn"
      ? "border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-200"
      : "border-line bg-surface text-ink",
  );
  return href ? (
    <Link href={href} className={cls} data-tile>
      {body}
    </Link>
  ) : (
    <div className={cls} data-tile>
      {body}
    </div>
  );
}

export default async function Page() {
  const viewer = await requirePermission("reports.view", "/admin/tableau-de-bord");
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("adminDashboard");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_stats");
  const showMoney = can(viewer, "prices.view");
  const canOrders = can(viewer, "orders.manage");
  const canUsers = can(viewer, "users.view");

  if (error || !data) {
    if (error) console.error("dashboard_stats", error);
    return (
      <>
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <p role="alert" className="m-0 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-800">
          {t("error")}
        </p>
      </>
    );
  }
  const s = data as unknown as Stats;
  const top = s.top_products;
  // Bars compare amounts (or units when prices are hidden)
  const measure = (p: Stats["top_products"][number]) => Number(showMoney ? p.amount : p.units);
  const max = Math.max(1, ...top.map(measure));

  return (
    <>
      <div>
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <p className="m-0 mt-1 text-muted">{t("subtitle")}</p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <Tile
          value={formatInt(s.pending_orders)}
          label={t("pending", { count: s.pending_orders })}
          href={canOrders ? "/admin/commandes" : undefined}
          tone="warn"
        />
        <Tile value={formatInt(s.week_orders)} label={t("weekOrders", { count: s.week_orders })} />
        {showMoney ? (
          <Tile
            value={formatInt(Math.round(Number(s.week_total)))}
            unit={locale === "ar" ? "دج" : "DA"}
            label={t("weekTotal")}
          />
        ) : null}
        <Tile value={formatInt(s.active_clients)} label={t("activeClients", { count: s.active_clients })} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section
          className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-line bg-surface p-5"
          aria-labelledby="top-h"
        >
          <h2 id="top-h" className="m-0 text-[22px] font-bold">
            {t("topTitle")} <span className="text-[16px] font-normal text-muted">· {t("days30")}</span>
          </h2>
          {top.length === 0 ? (
            <p className="m-0 text-muted">{t("topEmpty")}</p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-4 p-0">
              {top.map((p) => (
                <li key={p.id} data-top={p.name_fr}>
                  <div className="flex items-baseline justify-between gap-3">
                    <strong className="min-w-0 truncate">{locale === "ar" && p.name_ar ? p.name_ar : p.name_fr}</strong>
                    <span className="num shrink-0 text-gray-700">
                      {showMoney ? formatMoney(p.amount, locale) : t("units", { count: Number(p.units) })}
                    </span>
                  </div>
                  <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.max(3, (measure(p) / max) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section
          className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-line bg-surface p-5"
          aria-labelledby="idle-h"
        >
          <h2 id="idle-h" className="m-0 text-[22px] font-bold">
            {t("idleTitle")}
          </h2>
          <p className="m-0 text-muted">{t("idleHelp")}</p>
          {s.inactive_clients.length === 0 ? (
            <p className="m-0 font-semibold text-green-800">{t("idleEmpty")}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {s.inactive_clients.map((c) => {
                const name = c.company_name || c.full_name || c.username;
                return (
                  <li
                    key={c.id}
                    data-idle={c.username}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3.5"
                  >
                    <div className="min-w-0">
                      {canUsers ? (
                        <Link href={`/admin/clients?gerer=${c.id}#gerer`} className="font-semibold text-ink">
                          {name}
                        </Link>
                      ) : (
                        <strong>{name}</strong>
                      )}
                      <span className="block text-[15px] text-muted">
                        {c.last_order ? t("lastOrder", { date: formatDate(c.last_order, locale) }) : t("neverOrdered")}
                      </span>
                    </div>
                    {c.phone ? (
                      <a
                        href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}
                        className={buttonClasses(
                          "secondary",
                          "sm",
                          "border-green-300 text-green-800 hover:bg-green-50",
                        )}
                        aria-label={t("callName", { name })}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path
                            d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinejoin="round"
                          />
                        </svg>
                        {t("call")}
                      </a>
                    ) : (
                      <span className="text-[15px] text-muted">{t("noPhone")}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
