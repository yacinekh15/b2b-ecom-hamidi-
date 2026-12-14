import "server-only";

import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getTranslations } from "next-intl/server";
import { can, type Viewer } from "@/lib/auth";
import { unitsText } from "@/lib/catalog-text";
import { formatDeliveryDay } from "@/lib/delivery";
import { formatDate } from "@/lib/format";
import { getOrderDetail } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { ReceiptDocument, type ReceiptData } from "./receipt";

/** Only PNG and JPEG can be embedded in the PDF. */
async function loadLogo(url: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const png = buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const jpg = buf[0] === 0xff && buf[1] === 0xd8;
    return png || jpg ? buf : null;
  } catch {
    return null;
  }
}

/**
 * Builds the bon de commande PDF of an order, or null when the viewer may
 * not see it (own order for a client; any order with orders.manage).
 * The document is in French (names in French, Arabic glyphs supported).
 */
export async function renderOrderReceipt(viewer: Viewer, orderId: number) {
  const order = await getOrderDetail(viewer, "fr", orderId);
  if (!order) return null;
  const isManager = can(viewer, "orders.manage");
  if (order.clientId !== viewer.id && !isManager) return null;

  const supabase = await createClient();
  const [settings, { data: client }, t] = await Promise.all([
    getSettings(),
    supabase.from("profiles").select("username, company_name, full_name, phone").eq("id", order.clientId).maybeSingle(),
    getTranslations({ locale: "fr", namespace: "receipt" }),
  ]);

  const pageTemplate = t.raw("page") as string;
  const data: ReceiptData = {
    labels: {
      title: t("title"),
      number: t("number", { number: order.number }),
      date: t("date", {
        date: formatDate(order.createdAt, "fr", { day: "2-digit", month: "2-digit", year: "numeric" }),
      }),
      phone: (phone) => t("phone", { phone }),
      client: t("client"),
      contact: (name) => t("contact", { name }),
      clientPhone: (phone) => t("clientPhone", { phone }),
      username: (username) => t("username", { username }),
      delivery: t("delivery"),
      deliveryDay: order.deliveryDate ? formatDeliveryDay(order.deliveryDate, "fr", true) : t("asap"),
      product: t("product"),
      ref: (sku) => t("ref", { sku }),
      qty: t("qty"),
      units: t("units"),
      unitPrice: t("unitPrice"),
      lineTotal: t("lineTotal"),
      total: t("total"),
      payment: t("payment"),
      // filled in by react-pdf during layout, outside the request: no t() call there
      page: (page, pages) =>
        pageTemplate
          .replace("{number}", order.number)
          .replace("{page}", String(page))
          .replace("{pages}", String(pages)),
    },
    company: {
      name: settings.companyName ?? "",
      address: settings.companyAddress,
      phone: settings.companyPhone,
      legal: settings.companyLegal,
      footer: settings.receiptFooter,
    },
    logo: await loadLogo(settings.logoUrl),
    client: {
      company: client?.company_name || client?.full_name || client?.username || "",
      contact: client?.company_name ? client.full_name : null,
      phone: client?.phone ?? null,
      username: client?.username ?? "",
    },
    deliveryAddress: order.deliveryAddress,
    lines: order.lines.map((l) => ({
      name: l.name,
      sku: l.sku,
      qty: l.qty,
      units: unitsText(l.unit, l.qty * l.unitsPerPack, "fr"),
      unitPrice: l.unitPrice,
      lineTotal: l.lineTotal,
    })),
    total: order.total,
    showPrices: isManager || can(viewer, "prices.view"),
  };

  const buffer = await renderToBuffer(
    createElement(ReceiptDocument, { d: data }) as Parameters<typeof renderToBuffer>[0],
  );
  return { buffer, number: order.number };
}
