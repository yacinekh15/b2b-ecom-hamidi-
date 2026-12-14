import "server-only";

import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatAmount, formatInt } from "@/lib/format";

/*
 * Bon de commande (A4), design: design-reference/Receipt.dc.html.
 * Inter for Latin text, IBM Plex Sans Arabic as fallback for Arabic names.
 * Columns: Produit (+ réf.), Qté, Unités, Prix unitaire, Total (DA).
 * No format column, no client remark, no signature boxes.
 */

const FONT_DIR = path.join(process.cwd(), "src/lib/pdf/fonts");
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Inter",
    fonts: [
      { src: path.join(FONT_DIR, "Inter-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "Inter-Bold.ttf"), fontWeight: 700 },
    ],
  });
  Font.register({
    family: "PlexArabic",
    fonts: [
      { src: path.join(FONT_DIR, "IBMPlexSansArabic-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "IBMPlexSansArabic-Bold.ttf"), fontWeight: 700 },
    ],
  });
  // Do not cut words with hyphens
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

export type ReceiptData = {
  labels: {
    title: string;
    number: string;
    date: string;
    phone: (p: string) => string;
    client: string;
    contact: (n: string) => string;
    clientPhone: (p: string) => string;
    username: (u: string) => string;
    delivery: string;
    deliveryDay: string;
    product: string;
    ref: (s: string) => string;
    qty: string;
    units: string;
    unitPrice: string;
    lineTotal: string;
    total: string;
    payment: string;
    page: (page: number, pages: number) => string;
  };
  company: { name: string; address: string | null; phone: string | null; legal: string | null; footer: string | null };
  /** PNG or JPEG bytes */
  logo: Buffer | null;
  client: { company: string; contact: string | null; phone: string | null; username: string };
  deliveryAddress: string | null;
  lines: { name: string; sku: string | null; qty: number; units: string; unitPrice: number; lineTotal: number }[];
  total: number;
  showPrices: boolean;
};

const ink = "#111827";
const muted = "#4B5563";
const line = "#9CA3AF";

const s = StyleSheet.create({
  page: {
    fontFamily: ["Inter", "PlexArabic"] as unknown as string,
    fontSize: 10,
    color: ink,
    paddingTop: 40,
    paddingBottom: 64,
    paddingHorizontal: 42,
  },
  // lineHeight is set here, not on the Page: on the Page it hides texts that
  // use `render` (react-pdf), such as the page number
  body: { lineHeight: 1.35 },
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 14,
    borderBottom: `1.5pt solid ${ink}`,
  },
  headLeft: { flexDirection: "row", gap: 12, maxWidth: "62%" },
  logo: { width: 86, height: 58, objectFit: "contain" },
  company: { fontSize: 16, fontWeight: 700, marginBottom: 3 },
  small: { fontSize: 9, color: muted },
  headRight: { alignItems: "flex-end" },
  title: { fontSize: 16, fontWeight: 700, letterSpacing: 0.3 },
  number: { fontSize: 12, fontWeight: 700, marginTop: 4 },
  boxes: { flexDirection: "row", gap: 12, marginTop: 16, marginBottom: 22 },
  box: { flex: 1, border: `1pt solid ${line}`, borderRadius: 5, padding: 10 },
  boxTitle: { fontSize: 8, fontWeight: 700, color: muted, letterSpacing: 0.6, marginBottom: 3 },
  boxMain: { fontSize: 12, fontWeight: 700, marginBottom: 2 },
  table: { border: `1pt solid ${line}` },
  tr: { flexDirection: "row", borderTop: `1pt solid ${line}` },
  th: { fontWeight: 700, backgroundColor: "#F3F4F6", paddingVertical: 6, paddingHorizontal: 6 },
  td: { paddingVertical: 6, paddingHorizontal: 6, borderLeft: `1pt solid ${line}` },
  cName: { flex: 3.2, borderLeft: "none" },
  cQty: { flex: 0.9, textAlign: "right" },
  cUnits: { flex: 1.4, textAlign: "right" },
  cPrice: { flex: 1.5, textAlign: "right" },
  cTotal: { flex: 1.5, textAlign: "right" },
  totalLabel: {
    flex: 7.0,
    textAlign: "right",
    fontSize: 12,
    fontWeight: 700,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  totalValue: {
    flex: 1.5,
    textAlign: "right",
    fontSize: 12,
    fontWeight: 700,
    paddingVertical: 8,
    paddingHorizontal: 6,
    backgroundColor: "#F3F4F6",
    borderLeft: `1pt solid ${line}`,
  },
  payment: { marginTop: 12, color: muted },
  footerLine: { position: "absolute", left: 42, right: 42, bottom: 44, borderTop: `1pt solid ${line}` },
  footerLeft: { position: "absolute", left: 42, right: 200, bottom: 28, fontSize: 8.5, color: muted },
  footerRight: {
    position: "absolute",
    right: 42,
    bottom: 28,
    width: 180,
    textAlign: "right",
    fontSize: 8.5,
    color: muted,
  },
});

export function ReceiptDocument({ d }: { d: ReceiptData }) {
  registerFonts();
  const L = d.labels;
  const priceCols = d.showPrices;
  return (
    <Document title={`${L.title} ${L.number}`} author={d.company.name} language="fr">
      <Page size="A4" style={s.page}>
        <View style={s.body}>
          <View style={s.head}>
            <View style={s.headLeft}>
              {d.logo ? (
                // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
                <Image src={d.logo} style={s.logo} />
              ) : null}
              <View>
                <Text style={s.company}>{d.company.name}</Text>
                {d.company.address ? <Text>{d.company.address}</Text> : null}
                {d.company.phone ? <Text>{L.phone(d.company.phone)}</Text> : null}
                {d.company.legal ? <Text style={s.small}>{d.company.legal}</Text> : null}
              </View>
            </View>
            <View style={s.headRight}>
              <Text style={s.title}>{L.title}</Text>
              <Text style={s.number}>{L.number}</Text>
              <Text>{L.date}</Text>
            </View>
          </View>

          <View style={s.boxes}>
            <View style={s.box}>
              <Text style={s.boxTitle}>{L.client}</Text>
              <Text style={s.boxMain}>{d.client.company}</Text>
              {d.client.contact || d.client.phone ? (
                <Text>
                  {[
                    d.client.contact ? L.contact(d.client.contact) : null,
                    d.client.phone ? L.clientPhone(d.client.phone) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              ) : null}
              <Text>{L.username(d.client.username)}</Text>
            </View>
            <View style={s.box}>
              <Text style={s.boxTitle}>{L.delivery}</Text>
              <Text style={s.boxMain}>{L.deliveryDay}</Text>
              {d.deliveryAddress ? <Text>{d.deliveryAddress}</Text> : null}
            </View>
          </View>

          <View style={s.table}>
            <View style={[s.tr, { borderTop: "none" }]} fixed>
              <Text style={[s.th, s.cName]}>{L.product}</Text>
              <Text style={[s.th, s.td, s.cQty]}>{L.qty}</Text>
              <Text style={[s.th, s.td, s.cUnits]}>{L.units}</Text>
              {priceCols ? <Text style={[s.th, s.td, s.cPrice]}>{L.unitPrice}</Text> : null}
              {priceCols ? <Text style={[s.th, s.td, s.cTotal]}>{L.lineTotal}</Text> : null}
            </View>
            {d.lines.map((l, i) => (
              <View key={i} style={s.tr} wrap={false}>
                <View style={[s.td, s.cName]}>
                  <Text style={{ fontWeight: 700 }}>{l.name}</Text>
                  {l.sku ? <Text style={s.small}>{L.ref(l.sku)}</Text> : null}
                </View>
                <Text style={[s.td, s.cQty, { fontWeight: 700 }]}>{formatInt(l.qty)}</Text>
                <Text style={[s.td, s.cUnits]}>{l.units}</Text>
                {priceCols ? <Text style={[s.td, s.cPrice]}>{formatAmount(l.unitPrice)}</Text> : null}
                {priceCols ? <Text style={[s.td, s.cTotal]}>{formatAmount(l.lineTotal)}</Text> : null}
              </View>
            ))}
            {priceCols ? (
              <View style={s.tr} wrap={false}>
                <Text style={s.totalLabel}>{L.total}</Text>
                <Text style={s.totalValue}>{formatAmount(d.total)}</Text>
              </View>
            ) : null}
          </View>

          <Text style={s.payment}>{L.payment}</Text>
        </View>

        <View style={s.footerLine} fixed />
        <Text style={s.footerLeft} fixed>
          {d.company.footer ?? ""}
        </Text>
        <Text style={s.footerRight} fixed render={({ pageNumber, totalPages }) => L.page(pageNumber, totalPages)} />
      </Page>
    </Document>
  );
}
