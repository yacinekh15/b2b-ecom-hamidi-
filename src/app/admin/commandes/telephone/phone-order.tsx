"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { placeOrderForClient, searchClients, type ClientChoice } from "@/app/actions/admin-orders";
import { formatDeliveryDay } from "@/lib/delivery";
import { formatMoney } from "@/lib/format";
import { useDraft } from "@/lib/order-store";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

/** Client picker: search active clients, choosing one reloads the page with ?client=. */
export function ClientPicker() {
  const t = useTranslations("phoneOrder");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ClientChoice[] | null>(null);
  const [, start] = useTransition();

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      start(async () => {
        const list = await searchClients(query);
        if (!stale) setResults(list);
      });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="flex max-w-[640px] flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
      <Field label={t("clientSearch")} htmlFor="client-search">
        <Input
          id="client-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("clientPlaceholder")}
          className="h-[52px]"
          autoFocus
        />
      </Field>
      {results && results.length === 0 ? <p className="m-0 text-muted">{t("noClient")}</p> : null}
      {results?.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {results.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => router.push(`/admin/commandes/telephone?client=${c.id}`)}
                className="flex w-full flex-col items-start rounded-xl border-2 border-line px-4 py-3 text-start hover:border-primary hover:bg-primary-tint"
              >
                <strong>{c.name}</strong>
                <span className="text-[15px] text-muted">
                  {c.username}
                  {c.phone ? (
                    <>
                      {" · "}
                      <bdi dir="ltr">{c.phone}</bdi>
                    </>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Sticky bar + summary form; sends place_order with p_client. */
export function PhoneOrderBar({
  client,
  days,
  minOrder,
}: {
  client: { id: string; name: string; address: string };
  days: string[];
  minOrder: number;
}) {
  const t = useTranslations("phoneOrder");
  const tc = useTranslations("catalog");
  const tk = useTranslations("cart");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { draft, clear, ready } = useDraft(`phone:${client.id}`);
  const [address, setAddress] = useState(client.address);
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);

  const items = Object.values(draft.items).filter((it) => it.qty > 0);
  const total = items.reduce((s, it) => s + (it.price ?? 0) * it.qty, 0);
  if (!ready) return null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await placeOrderForClient(client.id, {
        items: items.map((it) => ({ packagingId: it.packagingId, qty: it.qty })),
        address,
        date,
        note,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      dialog.current?.close();
      clear();
      router.push(`/admin/commandes?onglet=toutes&id=${res.id}`);
    });
  }

  return (
    <div className="sticky bottom-0 z-10 pb-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border-2 border-primary bg-surface px-4 py-3 shadow-[0_-4px_16px_rgb(17_24_39/0.08)]">
        <div className="min-w-0 flex-1" aria-live="polite">
          <div className="text-[16px] text-muted">{tc("chosen", { count: items.length })}</div>
          <div className="num text-[24px] font-bold">{tc("total", { amount: formatMoney(total, locale) })}</div>
        </div>
        <Button size="xl" disabled={items.length === 0} onClick={() => dialog.current?.showModal()}>
          {t("summary")} →
        </Button>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="phone-summary-title"
        className="m-auto w-[min(560px,calc(100vw-32px))] rounded-2xl border border-line bg-surface p-0 text-ink"
      >
        <form onSubmit={submit} className="flex flex-col gap-4 p-6">
          <h2 id="phone-summary-title" className="m-0 text-[22px] font-bold">
            {t("summaryTitle", { name: client.name })}
          </h2>
          <p className="m-0">
            {tc("chosen", { count: items.length })} ·{" "}
            <strong className="num">{tc("total", { amount: formatMoney(total, locale) })}</strong>
          </p>
          {minOrder > 0 && total < minOrder ? (
            <p className="m-0 rounded-[10px] bg-amber-100 px-3.5 py-2.5 text-amber-800">
              {t("minNote", { min: formatMoney(minOrder, locale) })}
            </p>
          ) : null}
          <Field label={tk("address")} htmlFor="p-address">
            <Textarea
              id="p-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={500}
            />
          </Field>
          <Field label={tk("day")} htmlFor="p-day">
            <Select id="p-day" value={date} onChange={(e) => setDate(e.target.value)}>
              <option value="">{tk("asap")}</option>
              {days.map((d) => (
                <option key={d} value={d}>
                  {formatDeliveryDay(d, locale)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tk("note")} htmlFor="p-note">
            <Textarea id="p-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
          {error ? (
            <p role="alert" className="m-0 rounded-[10px] bg-red-50 px-3.5 py-2.5 font-semibold text-red-800">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => dialog.current?.close()}
              disabled={pending}
            >
              {t("keepEditing")}
            </Button>
            <Button type="submit" size="lg" pending={pending}>
              {t("create")}
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
