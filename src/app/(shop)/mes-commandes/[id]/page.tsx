import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { can, requireViewer } from "@/lib/auth";
import { unitsText } from "@/lib/catalog-text";
import { formatDeliveryDay } from "@/lib/delivery";
import { formatDate, formatDateTime, formatInt, formatMoney } from "@/lib/format";
import { getOrderDetail } from "@/lib/orders";
import { StatusPill } from "@/components/ui/status-pill";
import { OrderActions } from "../order-actions";

export default async function OrderDetailPage({ params }: PageProps<"/mes-commandes/[id]">) {
  const { id } = await params;
  const [viewer, locale] = await Promise.all([
    requireViewer(`/mes-commandes/${encodeURIComponent(id)}`),
    getLocale() as Promise<Locale>,
  ]);
  const order = /^\d{1,12}$/.test(id) ? await getOrderDetail(viewer, locale, Number(id)) : null;
  // "Mes commandes" shows only the viewer's own orders (staff use the admin screen)
  if (!order || order.clientId !== viewer.id) notFound();

  const t = await getTranslations("orders");
  const showPrices = can(viewer, "prices.view");

  return (
    <main className="mx-auto max-w-[1000px] px-3 py-6 pb-14 sm:px-6 sm:py-8">
      <Link href="/mes-commandes" className="inline-block py-2 font-semibold no-underline hover:underline">
        {t("back")}
      </Link>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="m-0 text-[30px] leading-tight font-bold">{t("number", { number: order.number })}</h1>
          <p className="m-0 text-muted">{t("placedOn", { date: formatDateTime(order.createdAt, locale) })}</p>
        </div>
        <StatusPill status={order.status} className="px-3 py-1 text-[17px]" />
      </div>
      <p className="mt-3 mb-5 text-[19px] text-gray-700">{order.help}</p>

      <OrderActions
        order={{ id: order.id, number: order.number, status: order.status }}
        canEdit={can(viewer, "orders.edit_own_pending")}
        canReorder={can(viewer, "orders.create")}
        showDetail={false}
      />

      <section
        aria-labelledby="lines-title"
        className="mt-6 overflow-hidden rounded-[14px] border border-line bg-surface"
      >
        <h2 id="lines-title" className="m-0 border-b border-line bg-gray-50 px-5 py-3 text-[19px] font-bold">
          {t("lines")}
        </h2>
        <ul className="m-0 list-none p-0">
          {order.lines.map((l) => (
            <li
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-gray-200 px-5 py-3.5 last:border-b-0"
            >
              <div className="min-w-0 flex-[1_1_260px]">
                <Link href={`/produit/${l.productId}`} className="font-bold text-ink no-underline hover:underline">
                  {l.name}
                </Link>
                {l.sku ? <div className="text-[16px] text-muted">{l.sku}</div> : null}
              </div>
              <div className="text-end">
                <div>
                  <strong className="num">{formatInt(l.qty)}</strong> × {l.format}
                  {l.unitsPerPack > 1 ? (
                    <span className="text-muted"> = {unitsText(l.unit, l.qty * l.unitsPerPack, locale)}</span>
                  ) : null}
                </div>
                {showPrices ? (
                  <div className="text-[16px] text-muted">
                    <span className="num">{formatMoney(l.unitPrice, locale)}</span> ·{" "}
                    <strong className="num text-ink">{formatMoney(l.lineTotal, locale)}</strong>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {showPrices ? (
          <div className="flex items-baseline justify-between border-t-2 border-line bg-gray-50 px-5 py-4">
            <span className="text-[19px] font-semibold">{t("total")}</span>
            <strong className="num text-[26px]">{formatMoney(order.total, locale)}</strong>
          </div>
        ) : null}
      </section>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section aria-labelledby="delivery-title" className="rounded-[14px] border border-line bg-surface p-5">
          <h2 id="delivery-title" className="mt-0 mb-3 text-[19px] font-bold">
            {t("delivery")}
          </h2>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">{t("deliveryDate")}</dt>
            <dd className="m-0 font-semibold">
              {order.deliveryDate ? formatDeliveryDay(order.deliveryDate, locale, true) : t("asap")}
            </dd>
            <dt className="text-muted">{t("address")}</dt>
            <dd className="m-0 font-semibold whitespace-pre-line">{order.deliveryAddress || t("noAddress")}</dd>
            {order.note ? (
              <>
                <dt className="text-muted">{t("note")}</dt>
                <dd className="m-0 whitespace-pre-line">{order.note}</dd>
              </>
            ) : null}
          </dl>
        </section>

        <section aria-labelledby="history-title" className="rounded-[14px] border border-line bg-surface p-5">
          <h2 id="history-title" className="mt-0 mb-3 text-[19px] font-bold">
            {t("history")}
          </h2>
          <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
            {order.history.map((h, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusPill status={h.status} />
                <span className="text-muted">
                  {formatDate(h.at, locale, {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {h.byClient && h.status !== "pending" ? ` · ${t("byYou")}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
