"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { cancelMyOrder, loadOrderForEdit, reorder, type ReorderResult } from "@/app/actions/orders";
import { useCart, useDraft } from "@/lib/order-store";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { OrderStatus } from "@/components/ui/status-pill";

function ReorderIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  );
}

/** Buttons for one order: Modifier, Commander à nouveau, PDF, Voir le détail, Annuler. */
export function OrderActions({
  order,
  canEdit,
  canReorder,
  showDetail = true,
}: {
  order: { id: number; number: string; status: OrderStatus };
  canEdit: boolean;
  canReorder: boolean;
  showDetail?: boolean;
}) {
  const t = useTranslations("orders");
  const router = useRouter();
  const { startEdit, add } = useCart();
  const { draft, replace } = useDraft();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<ReorderResult, { ok: true }> | null>(null);
  const [editing, startEditing] = useTransition();
  const [reordering, startReorder] = useTransition();
  const editable = canEdit && order.status === "pending";

  function edit() {
    setError(null);
    startEditing(async () => {
      const res = await loadOrderForEdit(order.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      startEdit(res.order, res.lines);
      router.push("/commande");
    });
  }

  function again() {
    setError(null);
    setResult(null);
    startReorder(async () => {
      const res = await reorder(order.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // Fill the quick-order list (one format per product there); a second
      // format of the same product goes straight into "Ma commande".
      const items = { ...draft.items };
      const formats = { ...draft.formats };
      const seen = new Set<number>();
      const extra: { productId: number; packagingId: number; qty: number }[] = [];
      for (const it of res.available) {
        if (seen.has(it.productId)) {
          extra.push(it);
          continue;
        }
        seen.add(it.productId);
        items[it.productId] = { packagingId: it.packagingId, qty: it.qty, price: it.price };
        formats[it.productId] = it.packagingId;
      }
      replace({ items, formats });
      if (extra.length) add(extra);
      if (res.unavailable.length === 0) router.push("/");
      else setResult(res);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2.5">
        {editable ? (
          <Button size="lg" onClick={edit} pending={editing}>
            {t("edit")}
          </Button>
        ) : null}
        {canReorder ? (
          <Button
            variant="secondary"
            size="lg"
            onClick={again}
            pending={reordering}
            className="border-primary text-primary hover:bg-primary-tint"
          >
            <ReorderIcon />
            {t("reorder")}
          </Button>
        ) : null}
        <a
          href={`/bon-de-commande/${order.id}`}
          className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}
          download
        >
          <DownloadIcon />
          {t("pdf")}
        </a>
        {showDetail ? (
          <Link
            href={`/mes-commandes/${order.id}`}
            className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}
          >
            {t("detail")}
          </Link>
        ) : null}
        {editable ? (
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
              const res = await cancelMyOrder(order.id);
              if (!res.ok) return res.error;
              router.refresh();
            }}
          />
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="m-0 rounded-[10px] bg-red-50 px-3.5 py-2.5 font-semibold text-red-800">
          {error}
        </p>
      ) : null}

      {result ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-100 px-4 py-3 text-amber-900"
        >
          {result.available.length > 0 ? (
            <strong>{t("reorderDone", { count: result.available.length })}</strong>
          ) : (
            <strong>{t("reorderNone")}</strong>
          )}
          <span>{t("reorderUnavailable")}</span>
          <ul className="m-0 ps-5">
            {result.unavailable.map((u, i) => (
              <li key={i}>
                {u.name} ({u.format}) — {u.reason === "out" ? t("reasonOut") : t("reasonGone")}
              </li>
            ))}
          </ul>
          {result.available.length > 0 ? (
            <Link href="/" className={buttonClasses("primary", "lg", "self-start text-white hover:text-white")}>
              {t("reorderGo")}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
