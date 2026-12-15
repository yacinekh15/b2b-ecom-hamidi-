import Form from "next/form";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { requirePermission } from "@/lib/auth";
import {
  ADMIN_ORDERS_PAGE_SIZE,
  ADMIN_TABS,
  CANCELLABLE,
  EDITABLE,
  NEXT_STATUS,
  getAdminOrder,
  listAdminOrders,
  receivedWhen,
  tabCounts,
  type AdminOrderDetail,
  type AdminTab,
} from "@/lib/admin-orders";
import { formatDeliveryDay } from "@/lib/delivery";
import { formatDate, formatInt, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buttonClasses } from "@/components/ui/button";
import { statusColors } from "@/components/ui/status-pill";
import { Pagination } from "@/components/catalog/pagination";
import { LiveRefresh } from "@/components/admin/live-refresh";
import { OrderStaffActions } from "./order-staff-actions";

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/commandes">) {
  const [viewer, locale, sp] = await Promise.all([
    requirePermission("orders.manage", "/admin/commandes"),
    getLocale() as Promise<Locale>,
    searchParams,
  ]);
  const t = await getTranslations("adminOrders");
  const ts = await getTranslations("status");
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const tab: AdminTab = one(sp.onglet) in ADMIN_TABS ? (one(sp.onglet) as AdminTab) : "nouvelles";
  const q = one(sp.q).slice(0, 60);
  const page = Math.max(1, Math.min(10_000, parseInt(one(sp.page), 10) || 1));
  const idParam = one(sp.id);

  const [{ rows, total }, counts] = await Promise.all([listAdminOrders(locale, tab, q, page), tabCounts()]);
  const selectedId = /^\d{1,12}$/.test(idParam) ? Number(idParam) : rows[0]?.id;
  const selected = selectedId ? await getAdminOrder(viewer, locale, selectedId) : null;

  const href = (p: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const merged = { onglet: tab === "nouvelles" ? undefined : tab, q: q || undefined, ...p };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, String(v));
    const s = params.toString();
    return `/admin/commandes${s ? `?${s}` : ""}`;
  };
  const label = (s: string) => (s === "pending" ? t("statusPending") : ts(s as never));

  return (
    <>
      <LiveRefresh />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
          <Form role="search" action="/admin/commandes" className="flex w-full gap-2 sm:w-auto">
            {tab !== "nouvelles" ? <input type="hidden" name="onglet" value={tab} /> : null}
            <label htmlFor="qs" className="sr-only">
              {t("search")}
            </label>
            <input
              id="qs"
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t("searchPlaceholder")}
              className="h-12 min-w-0 flex-1 rounded-[10px] border-2 border-line-strong bg-surface px-3.5 sm:w-[250px] sm:flex-none"
            />
            <button type="submit" className={buttonClasses("secondary", "md", "h-12")}>
              {t("search")}
            </button>
          </Form>
          <Link
            href="/admin/commandes/telephone"
            className={buttonClasses("primary", "md", "h-12 text-white hover:text-white")}
          >
            {t("phoneOrder")}
          </Link>
        </div>
      </div>

      <nav aria-label={t("tabsLabel")} className="flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(ADMIN_TABS) as AdminTab[]).map((k) => (
          <Link
            key={k}
            href={href({ onglet: k === "nouvelles" ? undefined : k, page: undefined, id: undefined })}
            aria-current={k === tab ? "page" : undefined}
            className={cn(
              "flex h-11 flex-none items-center gap-1 rounded-3xl border-2 px-4 font-semibold whitespace-nowrap no-underline",
              k === tab
                ? "border-ink bg-ink text-white hover:text-white"
                : "border-line bg-surface text-ink hover:border-gray-400 hover:text-ink",
            )}
          >
            {t(`tabs.${k}`)} <span className="font-normal opacity-80">({counts[k]})</span>
          </Link>
        ))}
      </nav>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2.5 lg:max-w-[340px]">
          {rows.length === 0 ? (
            <p className="m-0 rounded-xl bg-surface p-5 text-center text-muted">{t("empty")}</p>
          ) : (
            <ul aria-label={t("listLabel")} className="m-0 flex list-none flex-col gap-2.5 p-0">
              {rows.map((o) => {
                const on = o.id === selected?.id;
                return (
                  <li key={o.id}>
                    <Link
                      href={href({ id: o.id, page: page > 1 ? page : undefined }) + "#detail"}
                      aria-current={on ? "true" : undefined}
                      data-admin-order={o.number}
                      className={cn(
                        "flex flex-col gap-1 rounded-xl border-2 px-4 py-3 text-ink no-underline hover:text-ink",
                        on ? "border-primary bg-primary-tint" : "border-line bg-surface hover:border-gray-400",
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <strong>{o.number}</strong>
                        <span className={cn("rounded-xl px-2.5 py-0.5 text-[14px] font-bold", statusColors[o.status])}>
                          {label(o.status)}
                        </span>
                      </span>
                      <span className="font-semibold">{o.client}</span>
                      <span className="flex items-center justify-between gap-2 text-[15px] text-muted">
                        <span>{o.when}</span>
                        <strong className="num text-ink">{formatMoney(o.total, locale)}</strong>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination
            page={page}
            pages={Math.ceil(total / ADMIN_ORDERS_PAGE_SIZE)}
            hrefFor={(p) => href({ page: p > 1 ? p : undefined })}
          />
        </div>

        <div id="detail" className="min-w-0 flex-[999_1_420px] scroll-mt-4">
          {selected ? (
            <OrderPanel order={selected} locale={locale} label={label} />
          ) : (
            <p className="m-0 rounded-[14px] border border-line bg-surface p-6 text-muted">{t("noSelection")}</p>
          )}
        </div>
      </div>
    </>
  );
}

async function OrderPanel({
  order,
  locale,
  label,
}: {
  order: AdminOrderDetail;
  locale: Locale;
  label: (s: string) => string;
}) {
  const t = await getTranslations("adminOrders");
  const next = NEXT_STATUS[order.status] ?? null;
  const when = await receivedWhen(order.createdAt, locale);
  const dt = (iso: string) =>
    formatDate(iso, locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <section
      aria-labelledby="order-title"
      className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5"
      data-selected-order={order.number}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="order-title" className="m-0 text-[24px] font-bold">
            {order.number}
          </h2>
          <div className="text-muted">{t("received", { when })}</div>
        </div>
        <span className={cn("rounded-xl px-3 py-1 font-bold", statusColors[order.status])}>{label(order.status)}</span>
      </div>

      <div className="grid gap-4 rounded-xl bg-gray-50 p-4 sm:grid-cols-2">
        <div>
          <div className="text-[15px] text-muted">{t("client")}</div>
          <strong>{order.client.name}</strong>
          <div className="text-[15px] text-muted">{order.client.username}</div>
          {order.client.phone ? (
            <a href={`tel:${order.client.phone.replace(/[^\d+]/g, "")}`} className="font-semibold">
              {t.rich("call", {
                phone: order.client.phone,
                num: (c) => <bdi dir="ltr">{c}</bdi>,
              })}
            </a>
          ) : null}
        </div>
        <div>
          <div className="text-[15px] text-muted">{t("delivery")}</div>
          <strong>{order.deliveryDate ? formatDeliveryDay(order.deliveryDate, locale, true) : t("asap")}</strong>
          <div className="whitespace-pre-line">{order.deliveryAddress || t("noAddress")}</div>
        </div>
      </div>

      {order.note ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 whitespace-pre-line">
          <strong>{t("clientNote")}</strong> {order.note}
        </div>
      ) : null}

      {/* focusable so the table can be scrolled with the keyboard on a phone */}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("colProduct")}>
        <table className="w-full border-collapse text-start">
          <thead>
            <tr className="border-b border-line text-[15px] text-muted">
              <th className="px-2 py-2 text-start font-semibold">{t("colProduct")}</th>
              <th className="px-2 py-2 text-start font-semibold">{t("colFormat")}</th>
              <th className="px-2 py-2 text-end font-semibold">{t("colQty")}</th>
              <th className="px-2 py-2 text-end font-semibold">{t("colTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((l) => (
              <tr key={l.id} className="border-b border-gray-200">
                <td className="px-2 py-2.5">
                  <strong>{l.name}</strong>
                  {l.sku ? <div className="text-[14px] text-muted">{l.sku}</div> : null}
                </td>
                <td className="px-2 py-2.5">{l.format}</td>
                <td className="num px-2 py-2.5 text-end font-bold">{formatInt(l.qty)}</td>
                <td className="num px-2 py-2.5 text-end">{formatMoney(l.lineTotal, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-baseline justify-end gap-3 border-t-2 border-ink pt-3">
        <span className="text-muted">{t("total")}</span>
        <strong className="num text-[26px]">{formatMoney(order.total, locale)}</strong>
      </div>

      <OrderStaffActions
        key={`${order.id}-${order.status}`}
        order={{ id: order.id, number: order.number, status: order.status }}
        nextStatus={next}
        canCancel={CANCELLABLE.includes(order.status)}
        canEdit={EDITABLE.includes(order.status)}
        lines={order.lines.map((l) => ({
          packagingId: l.packagingId,
          productId: l.productId,
          name: l.name,
          format: l.format,
          qty: l.qty,
        }))}
      />

      <div>
        <h3 className="mt-0 mb-2 text-[18px] font-bold">{t("history")}</h3>
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {order.history.map((h, i) => (
            <li key={i} className="flex items-center gap-2.5">
              <span className="size-2.5 flex-none rounded-full bg-primary" aria-hidden="true" />
              <span>
                <strong>{label(h.status)}</strong> — {dt(h.at)} ·{" "}
                {h.byClient
                  ? t("historyByClient")
                  : order.historyNames[i]
                    ? t("historyBy", { name: order.historyNames[i]! })
                    : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
