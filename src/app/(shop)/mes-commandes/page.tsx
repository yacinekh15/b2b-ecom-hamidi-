import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { can, requireViewer } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { getMyOrders, ORDER_TABS, ORDERS_PAGE_SIZE, type OrderTab } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/ui/status-pill";
import { Pagination } from "@/components/catalog/pagination";
import { OrderActions } from "./order-actions";
import { ClientNotices } from "@/components/notifications/client-notices";

const NUMBER_RE = /^CMD-\d{1,12}$/;

function CheckIcon() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
      className="flex-none"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M7 12.5l3.2 3L17 9" />
    </svg>
  );
}

export default async function MyOrdersPage({ searchParams }: PageProps<"/mes-commandes">) {
  const [viewer, locale, sp] = await Promise.all([
    requireViewer("/mes-commandes"),
    getLocale() as Promise<Locale>,
    searchParams,
  ]);
  const t = await getTranslations("orders");
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const tab: OrderTab = one(sp.statut) in ORDER_TABS ? (one(sp.statut) as OrderTab) : "toutes";
  const page = Math.max(1, Math.min(10_000, parseInt(one(sp.page), 10) || 1));
  const sent = one(sp.envoyee);
  const saved = one(sp.modifiee);

  const { orders, total } = await getMyOrders(viewer, locale, tab, page);
  const pages = Math.ceil(total / ORDERS_PAGE_SIZE);
  const hrefFor = (p: number) =>
    `/mes-commandes?${new URLSearchParams({ ...(tab !== "toutes" ? { statut: tab } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
  const canEdit = can(viewer, "orders.edit_own_pending");
  const canReorder = can(viewer, "orders.create");
  const showTotals = can(viewer, "prices.view");

  return (
    <main className="mx-auto max-w-[1000px] px-3 py-6 pb-14 sm:px-6 sm:py-8">
      {NUMBER_RE.test(sent) || NUMBER_RE.test(saved) ? (
        <div
          role="status"
          className="mb-6 flex items-center gap-4 rounded-[14px] border border-green-300 bg-green-50 px-5 py-4 text-green-900"
        >
          <CheckIcon />
          <div>
            <strong className="block text-[20px]">
              {sent ? t("sent", { number: sent }) : t("saved", { number: saved })}
            </strong>
            <span>{sent ? t("sentHint") : t("savedHint")}</span>
          </div>
        </div>
      ) : null}

      <ClientNotices />
      <h1 className="m-0 text-[30px] leading-tight font-bold md:text-[32px]">{t("title")}</h1>

      <nav aria-label={t("tabsLabel")} className="mt-4 mb-5 flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(ORDER_TABS) as OrderTab[]).map((k) => (
          <Link
            key={k}
            href={k === "toutes" ? "/mes-commandes" : `/mes-commandes?statut=${k}`}
            aria-current={k === tab ? "page" : undefined}
            className={cn(
              "flex h-12 flex-none items-center rounded-3xl border-2 px-[18px] font-semibold whitespace-nowrap no-underline",
              k === tab
                ? "border-ink bg-ink text-white hover:text-white"
                : "border-line bg-surface text-ink hover:border-gray-400 hover:text-ink",
            )}
          >
            {t(`tabs.${k}`)}
          </Link>
        ))}
      </nav>

      {orders.length === 0 ? (
        <div className="rounded-[14px] border border-line bg-surface p-6">
          <p className="m-0 text-[19px] font-semibold">{tab === "toutes" ? t("empty") : t("emptyTab")}</p>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {orders.map((o) => (
            <li key={o.id}>
              <article
                aria-labelledby={`order-${o.id}`}
                className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5"
                data-order={o.number}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 id={`order-${o.id}`} className="m-0 text-[21px] leading-tight font-bold">
                      {t("number", { number: o.number })}
                    </h2>
                    <div className="text-muted">
                      {t("meta", {
                        date: formatDate(o.createdAt, locale, { day: "2-digit", month: "2-digit", year: "numeric" }),
                        count: o.lineCount,
                      })}
                    </div>
                  </div>
                  <StatusPill status={o.status} className="px-3 py-1 text-[16px]" />
                </div>
                <p className="m-0 text-gray-700">{o.help}</p>
                <div className="flex flex-col gap-3 border-t border-line pt-3">
                  {showTotals ? (
                    <div>
                      <span className="text-muted">{t("total")}</span>{" "}
                      <strong className="num text-[22px]">{formatMoney(o.total, locale)}</strong>
                    </div>
                  ) : null}
                  <OrderActions
                    order={{ id: o.id, number: o.number, status: o.status }}
                    canEdit={canEdit}
                    canReorder={canReorder}
                  />
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}

      <Pagination page={page} pages={pages} hrefFor={hrefFor} />
    </main>
  );
}
