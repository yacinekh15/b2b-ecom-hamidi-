"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { advanceOrder, cancelOrderStaff, productForStaff, replaceItemsStaff } from "@/app/actions/admin-orders";
import { searchSuggestions, type Suggestion } from "@/app/actions/search";
import type { CatalogProduct } from "@/lib/catalog-types";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input, Select } from "@/components/ui/input";
import type { OrderStatus } from "@/components/ui/status-pill";
import { QtyStepper } from "@/components/catalog/qty-stepper";

export type EditorLine = { packagingId: number; productId: number; name: string; format: string; qty: number };

export function OrderStaffActions({
  order,
  nextStatus,
  canCancel,
  canEdit,
  lines,
}: {
  order: { id: number; number: string; status: OrderStatus };
  nextStatus: OrderStatus | null;
  canCancel: boolean;
  canEdit: boolean;
  lines: EditorLine[];
}) {
  const t = useTranslations("adminOrders");
  const ts = useTranslations("status");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();

  function advance() {
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await advanceOrder(order.id, order.status);
      if (!res.ok) setError(res.error);
      else if (nextStatus) setNotice(t("statusChanged", { status: ts(nextStatus) }));
      router.refresh();
    });
  }

  if (editing) {
    return (
      <ItemsEditor
        order={order}
        initial={lines}
        onClose={(saved) => {
          setEditing(false);
          if (saved) {
            setNotice(t("saved"));
            router.refresh();
          }
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {nextStatus ? (
        <Button size="xl" onClick={advance} pending={pending} className="self-start">
          {t(`next.${order.status as "pending" | "confirmed" | "preparing" | "ready"}`)} →
        </Button>
      ) : null}
      <div className="flex flex-wrap gap-2.5">
        {canEdit ? (
          <Button variant="secondary" size="lg" onClick={() => setEditing(true)}>
            {t("editItems")}
          </Button>
        ) : null}
        <a
          href={`/bon-de-commande/${order.id}?apercu=1`}
          target="_blank"
          rel="noopener"
          className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}
        >
          {t("printPdf")}
        </a>
        {canCancel ? (
          <ConfirmDialog
            trigger={(open) => (
              <Button variant="danger" size="lg" onClick={open}>
                {t("cancel")}
              </Button>
            )}
            title={t("cancelConfirm", { number: order.number })}
            description={t("cancelDesc")}
            confirmLabel={t("cancelYes")}
            cancelLabel={t("cancelNo")}
            onConfirm={async () => {
              const res = await cancelOrderStaff(order.id);
              if (!res.ok) return res.error;
              router.refresh();
            }}
          />
        ) : null}
      </div>
      {notice ? (
        <p role="status" className="m-0 rounded-[10px] bg-green-100 px-3.5 py-2.5 font-semibold text-green-900">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 rounded-[10px] bg-red-50 px-3.5 py-2.5 font-semibold text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ItemsEditor({
  order,
  initial,
  onClose,
}: {
  order: { id: number; number: string };
  initial: EditorLine[];
  onClose: (saved: boolean) => void;
}) {
  const t = useTranslations("adminOrders");
  const tc = useTranslations("catalog");
  const [lines, setLines] = useState<(EditorLine & { isNew?: boolean })[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  const setQty = (pid: number, qty: number) =>
    setLines((ls) => ls.map((l) => (l.packagingId === pid ? { ...l, qty: Math.max(1, Math.min(9999, qty || 1)) } : l)));

  function save() {
    setError(null);
    startSave(async () => {
      const res = await replaceItemsStaff(
        order.id,
        lines.map((l) => ({ packagingId: l.packagingId, qty: l.qty })),
      );
      if (!res.ok) setError(res.error);
      else onClose(true);
    });
  }

  return (
    <section
      aria-labelledby="edit-title"
      className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-primary-tint p-4"
    >
      <h3 id="edit-title" className="m-0 text-[20px] font-bold">
        {t("editTitle", { number: order.number })}
      </h3>
      <p className="m-0 text-[16px] text-muted">{t("editHint")}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {lines.map((l) => (
          <li
            key={l.packagingId}
            className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-3 py-2"
          >
            <div className="min-w-0">
              <strong>{l.name}</strong>
              <div className="text-[15px] text-muted">
                {l.format}
                {l.isNew ? ` · ${t("newLine")}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <QtyStepper
                value={l.qty}
                onChange={(n) => setQty(l.packagingId, n)}
                label={tc("qtyOf", { name: `${l.name} ${l.format}` })}
                active
              />
              <button
                type="button"
                onClick={() => setLines((ls) => ls.filter((x) => x.packagingId !== l.packagingId))}
                aria-label={t("removeLabel", { name: `${l.name} ${l.format}` })}
                className="min-h-11 px-2 text-red-700 underline hover:text-red-900"
              >
                {t("remove")}
              </button>
            </div>
          </li>
        ))}
      </ul>

      <AddProduct
        onAdd={(line) =>
          setLines((ls) => {
            const found = ls.find((l) => l.packagingId === line.packagingId);
            if (found) return ls.map((l) => (l === found ? { ...l, qty: Math.min(9999, l.qty + line.qty) } : l));
            return [...ls, { ...line, isNew: true }];
          })
        }
      />

      {error ? (
        <p role="alert" className="m-0 rounded-[10px] bg-red-50 px-3.5 py-2.5 font-semibold text-red-800">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2.5">
        <Button size="lg" onClick={save} pending={saving} disabled={lines.length === 0}>
          {t("save")}
        </Button>
        <Button variant="secondary" size="lg" onClick={() => onClose(false)} disabled={saving}>
          {t("close")}
        </Button>
      </div>
    </section>
  );
}

/** Search a product, pick a format and a quantity, add it to the lines. */
export function AddProduct({ onAdd }: { onAdd: (line: EditorLine) => void }) {
  const t = useTranslations("adminOrders");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Suggestion[]>([]);
  const [product, setProduct] = useState<CatalogProduct | null>(null);
  const [formatId, setFormatId] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [, start] = useTransition();

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      start(async () => {
        const res = await searchSuggestions(q);
        if (!stale) setResults(res.items);
      });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  function pick(id: number) {
    start(async () => {
      const p = await productForStaff(id);
      setProduct(p);
      const inStock = p?.formats.filter((f) => f.inStock) ?? [];
      setFormatId((inStock[inStock.length - 1] ?? p?.formats[0])?.id ?? null);
      setQty(1);
      setQuery("");
      setResults([]);
    });
  }

  const format = product?.formats.find((f) => f.id === formatId);
  const shown = query.trim().length >= 2 ? results : [];

  return (
    <div className="flex flex-col gap-2.5 rounded-[10px] border border-line bg-surface p-3">
      <label htmlFor="add-search" className="font-semibold">
        {t("addSearch")}
      </label>
      <Input id="add-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} className="h-12" />
      {shown.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {shown.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => pick(r.id)}
                className="w-full rounded-lg px-3 py-2 text-start hover:bg-gray-100"
              >
                <strong>{r.name}</strong> {r.sku ? <span className="text-muted">· {r.sku}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {product ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-[1_1_200px]">
            <div className="font-bold">{product.name}</div>
            <label htmlFor="add-format" className="text-[15px] text-muted">
              {t("pickFormat")}
            </label>
            <Select id="add-format" value={formatId ?? ""} onChange={(e) => setFormatId(Number(e.target.value))}>
              {product.formats.map((f) => (
                <option key={f.id} value={f.id} disabled={!f.inStock}>
                  {f.label}
                  {f.inStock ? "" : ` (${t("outOfStock")})`}
                </option>
              ))}
            </Select>
          </div>
          <QtyStepper value={qty} onChange={(n) => setQty(Math.max(1, n))} label={`${t("colQty")} ${product.name}`} />
          <Button
            size="lg"
            disabled={!format || !format.inStock}
            onClick={() => {
              if (!format) return;
              onAdd({ packagingId: format.id, productId: product.id, name: product.name, format: format.label, qty });
              setProduct(null);
            }}
          >
            {t("add")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
