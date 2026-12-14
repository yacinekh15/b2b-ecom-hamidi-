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

type ReceiptT = Awaited<ReturnType<typeof getTranslations<"receipt">>>;

/** Labels of the bon de commande (French), shared by real orders and the sample. */
function receiptLabels(
  t: ReceiptT,
  number: string,
  createdAt: string | Date,
  deliveryDate: string | null,
): ReceiptData["labels"] {
  const pageTemplate = t.raw("page") as string;
  return {
    title: t("title"),
    number: t("number", { number }),
    date: t("date", {
      date: formatDate(createdAt, "fr", { day: "2-digit", month: "2-digit", year: "numeric" }),
    }),
    phone: (phone) => t("phone", { phone }),
    client: t("client"),
    contact: (name) => t("contact", { name }),
    clientPhone: (phone) => t("clientPhone", { phone }),
    username: (username) => t("username", { username }),
    delivery: t("delivery"),
    deliveryDay: deliveryDate ? formatDeliveryDay(deliveryDate, "fr", true) : t("asap"),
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
      pageTemplate.replace("{number}", number).replace("{page}", String(page)).replace("{pages}", String(pages)),
  };
}

async function companyAndLogo(): Promise<Pick<ReceiptData, "company" | "logo">> {
  const settings = await getSettings();
  return {
    company: {
      name: settings.companyName ?? "",
      address: settings.companyAddress,
      phone: settings.companyPhone,
      legal: settings.companyLegal,
      footer: settings.receiptFooter,
    },
    logo: await loadLogo(settings.logoUrl),
  };
}

function render(data: ReceiptData) {
  return renderToBuffer(createElement(ReceiptDocument, { d: data }) as Parameters<typeof renderToBuffer>[0]);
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
  const [{ data: client }, t] = await Promise.all([
    supabase.from("profiles").select("username, company_name, full_name, phone").eq("id", order.clientId).maybeSingle(),
    getTranslations({ locale: "fr", namespace: "receipt" }),
  ]);

  const data: ReceiptData = {
    labels: receiptLabels(t, order.number, order.createdAt, order.deliveryDate),
    ...(await companyAndLogo()),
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

  return { buffer: await render(data), number: order.number };
}

/** "Voir un exemple de bon de commande" (settings): current company details and logo, sample lines. */
export async function renderSampleReceipt() {
  const t = await getTranslations({ locale: "fr", namespace: "receipt" });
  const lines = [
    {
      name: "Huile de tournesol 5 L",
      sku: "HT-05L",
      qty: 2,
      units: unitsText("bidon", 8, "fr"),
      unitPrice: 4850,
      lineTotal: 9700,
    },
    {
      name: "Eau minérale 1,5 L",
      sku: "EM-15L",
      qty: 10,
      units: unitsText("bouteille", 60, "fr"),
      unitPrice: 210,
      lineTotal: 2100,
    },
    {
      name: "Javel 1 L",
      sku: "JV-01L",
      qty: 3,
      units: unitsText("bouteille", 3, "fr"),
      unitPrice: 120,
      lineTotal: 360,
    },
  ];
  const data: ReceiptData = {
    labels: receiptLabels(t, "CMD-000000", new Date(), null),
    ...(await companyAndLogo()),
    client: { company: "Épicerie Exemple", contact: "Mohamed", phone: "0550 00 00 00", username: "epicerie.exemple" },
    deliveryAddress: "12 rue de l'Exemple, Alger",
    lines,
    total: lines.reduce((a, l) => a + l.lineTotal, 0),
    showPrices: true,
  };
  return render(data);
}
