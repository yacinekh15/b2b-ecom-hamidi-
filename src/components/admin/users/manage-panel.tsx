"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  resetUserPassword,
  saveUser,
  searchFormatsForPrice,
  setUserActive,
  type FormatChoice,
} from "@/app/actions/admin-users";
import type { Locale } from "@/i18n/config";
import type { UserDetail } from "@/lib/admin-users";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CredentialsCard } from "./credentials-card";

type PriceRow = {
  packagingId: number;
  product: string;
  sku: string | null;
  format: string;
  base: number | null;
  price: string;
  saved: string | null; // price in the database, null for a new row
};

const input = "h-12 w-full rounded-[10px] border-2 border-line-strong bg-surface px-3.5";
const priceStr = (n: number) => n.toFixed(2).replace(".", ",");

function initialPrices(u: UserDetail): PriceRow[] {
  return (u.prices ?? []).map((p) => ({ ...p, price: priceStr(p.price), saved: priceStr(p.price) }));
}

/** "Gérer : …" panel. canManage = may change the account; canPrices = prices.clients. */
export function ManagePanel({
  user,
  canManage,
  canPrices,
  closeHref,
}: {
  user: UserDetail;
  canManage: boolean;
  canPrices: boolean;
  closeHref: string;
}) {
  const t = useTranslations("adminUsers.manage");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const uid = useId();
  const isClient = user.role === "client";
  const pricesOn = isClient && canPrices && user.prices !== null;

  const initContact = {
    company_name: user.companyName,
    full_name: user.fullName,
    phone: user.phone,
    address: user.address,
  };
  const [contact, setContact] = useState(initContact);
  const [discount, setDiscount] = useState(String(user.discount).replace(".", ","));
  const [prices, setPrices] = useState(() => initialPrices(user));
  const [removed, setRemoved] = useState<number[]>([]);
  const [seen, setSeen] = useState(user);
  if (seen !== user) {
    setSeen(user);
    setContact(initContact);
    setDiscount(String(user.discount).replace(".", ","));
    setPrices(initialPrices(user));
    setRemoved([]);
  }
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reset, setReset] = useState<string | null>(null);

  const contactDirty = JSON.stringify(contact) !== JSON.stringify(initContact);
  const discountDirty = discount.replace(",", ".") !== String(user.discount);
  const changedPrices = prices.filter((p) => p.price !== p.saved);
  const dirty =
    (canManage && contactDirty) || (pricesOn && (discountDirty || changedPrices.length > 0 || removed.length > 0));

  async function onSave() {
    setPending(true);
    setError(null);
    setNotice(null);
    const r = await saveUser(user.id, {
      contact: canManage && contactDirty ? contact : undefined,
      discount: pricesOn && discountDirty ? discount : undefined,
      prices:
        pricesOn && (changedPrices.length || removed.length)
          ? { upsert: changedPrices.map((p) => ({ packagingId: p.packagingId, price: p.price })), remove: removed }
          : undefined,
    });
    setPending(false);
    if (!r.ok) return setError(r.error);
    setNotice(t("saved"));
    router.refresh();
  }

  const name = (isClient ? user.companyName || user.fullName : user.fullName) || user.username;

  return (
    <section
      aria-labelledby={`${uid}-t`}
      data-manage={user.username}
      className="flex scroll-mt-4 flex-col gap-5 rounded-[14px] border-2 border-primary bg-surface p-5 md:p-6"
      id="gerer"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${uid}-t`} className="m-0 text-[24px] font-bold">
          {t("title", { name })}
        </h2>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-[15px] font-semibold",
            user.isActive ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#E5E7EB] text-[#374151]",
          )}
        >
          {user.isActive ? t("active") : t("inactive")}
        </span>
      </div>
      <p className="m-0 -mt-3 text-[15px] text-muted">
        {t("username")}{" "}
        <span className="font-mono font-semibold text-ink" dir="ltr">
          {user.username}
        </span>
        {user.mustChangePassword ? ` · ${t("firstLoginPending")}` : ""}
      </p>

      {reset ? (
        <CredentialsCard
          title={t("resetDone", { name })}
          username={user.username}
          password={reset}
          phone={user.phone || null}
        />
      ) : null}

      <div className={cn("grid gap-6", isClient && "lg:grid-cols-2")}>
        {/* Contact details */}
        <div className="flex flex-col gap-4">
          <h3 className="m-0 text-[19px] font-bold">{t("contactTitle")}</h3>
          {isClient ? (
            <Field id={`${uid}-c`} label={t("company")}>
              <input
                id={`${uid}-c`}
                value={contact.company_name}
                onChange={(e) => setContact((c) => ({ ...c, company_name: e.target.value }))}
                className={input}
                maxLength={120}
                disabled={!canManage}
              />
            </Field>
          ) : null}
          <Field id={`${uid}-n`} label={isClient ? t("contact") : t("fullName")}>
            <input
              id={`${uid}-n`}
              value={contact.full_name}
              onChange={(e) => setContact((c) => ({ ...c, full_name: e.target.value }))}
              className={input}
              maxLength={120}
              disabled={!canManage}
            />
          </Field>
          <Field id={`${uid}-p`} label={t("phone")}>
            <div className="flex gap-2">
              <input
                id={`${uid}-p`}
                value={contact.phone}
                onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                className={input}
                inputMode="tel"
                dir="ltr"
                maxLength={30}
                disabled={!canManage}
              />
              {user.phone ? (
                <a
                  href={`tel:${user.phone.replace(/[^\d+]/g, "")}`}
                  className={buttonClasses("secondary", "md", "shrink-0 text-ink hover:text-ink")}
                >
                  {t("call")}
                </a>
              ) : null}
            </div>
          </Field>
          {isClient ? (
            <Field id={`${uid}-a`} label={t("address")}>
              <textarea
                id={`${uid}-a`}
                value={contact.address}
                onChange={(e) => setContact((c) => ({ ...c, address: e.target.value }))}
                className={`${input} h-auto min-h-[80px] py-3`}
                maxLength={400}
                disabled={!canManage}
              />
            </Field>
          ) : null}

          {canManage ? (
            <div className="flex flex-col items-start gap-3 pt-1">
              <ConfirmDialog
                trigger={(open) => (
                  <Button type="button" variant="secondary" onClick={open}>
                    {t("reset")}
                  </Button>
                )}
                title={t("resetTitle", { name })}
                description={t("resetDesc")}
                confirmLabel={t("resetYes")}
                cancelLabel={t("no")}
                confirmVariant="primary"
                onConfirm={async () => {
                  const r = await resetUserPassword(user.id);
                  if (!r.ok) return r.error;
                  setReset(r.password);
                  router.refresh();
                }}
              />
              {user.isActive ? (
                <ConfirmDialog
                  trigger={(open) => (
                    <Button type="button" variant="danger" onClick={open}>
                      {t("deactivate")}
                    </Button>
                  )}
                  title={t("deactivateTitle", { name })}
                  description={t("deactivateDesc")}
                  confirmLabel={t("deactivateYes")}
                  cancelLabel={t("no")}
                  onConfirm={async () => {
                    const r = await setUserActive(user.id, false);
                    if (!r.ok) return r.error;
                    setNotice(t("deactivated"));
                    router.refresh();
                  }}
                />
              ) : (
                <ConfirmDialog
                  trigger={(open) => (
                    <Button type="button" variant="success" onClick={open}>
                      {t("reactivate")}
                    </Button>
                  )}
                  title={t("reactivateTitle", { name })}
                  description={t("reactivateDesc")}
                  confirmLabel={t("reactivateYes")}
                  cancelLabel={t("no")}
                  confirmVariant="success"
                  onConfirm={async () => {
                    const r = await setUserActive(user.id, true);
                    if (!r.ok) return r.error;
                    setNotice(t("reactivated"));
                    router.refresh();
                  }}
                />
              )}
            </div>
          ) : (
            <p className="m-0 text-[15px] text-muted">{t("readOnly")}</p>
          )}
        </div>

        {/* Prices for this client */}
        {pricesOn ? (
          <div className="flex flex-col gap-4">
            <h3 className="m-0 text-[19px] font-bold">{t("pricesTitle")}</h3>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor={`${uid}-d`} className="font-semibold">
                {t("discount")}
              </label>
              <div className="flex h-12 items-center overflow-hidden rounded-[10px] border-2 border-line-strong bg-surface">
                <input
                  id={`${uid}-d`}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="num h-full w-20 border-0 bg-transparent px-3 text-center font-semibold outline-none"
                  inputMode="decimal"
                  maxLength={6}
                />
                <span className="flex h-full items-center bg-gray-100 px-3 font-semibold">%</span>
              </div>
            </div>
            <p className="m-0 text-[15px] text-muted">{t("specialHint")}</p>
            {prices.length ? (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {prices.map((p) => (
                  <li
                    key={p.packagingId}
                    data-special={p.sku ?? p.packagingId}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3"
                  >
                    <div className="min-w-[180px] flex-1">
                      <strong className="block">{p.product}</strong>
                      <span className="text-[14px] text-muted">
                        {p.format}
                        {p.base != null ? (
                          <>
                            {" · "}
                            {t("normal")} <s className="num">{formatMoney(p.base, locale)}</s>
                          </>
                        ) : null}
                        {p.saved === null ? ` · ${t("new")}` : ""}
                      </span>
                    </div>
                    <div className="flex h-12 items-center rounded-[10px] border-2 border-primary bg-surface pe-3 focus-within:outline-3 focus-within:outline-offset-1 focus-within:outline-[#F59E0B]">
                      <input
                        value={p.price}
                        onChange={(e) =>
                          setPrices((list) =>
                            list.map((x) => (x.packagingId === p.packagingId ? { ...x, price: e.target.value } : x)),
                          )
                        }
                        className="num h-full w-28 border-0 bg-transparent px-3 text-end font-bold outline-none"
                        inputMode="decimal"
                        aria-label={t("specialAria", { name: `${p.product} ${p.format}` })}
                        maxLength={20}
                      />
                      <span className="text-muted">{locale === "ar" ? "دج" : "DA"}</span>
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      aria-label={t("removeAria", { name: `${p.product} ${p.format}` })}
                      onClick={() => {
                        setPrices((list) => list.filter((x) => x.packagingId !== p.packagingId));
                        if (p.saved !== null) setRemoved((r) => [...r, p.packagingId]);
                      }}
                    >
                      {t("remove")}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-muted">{t("noSpecial")}</p>
            )}
            <AddSpecialPrice
              exclude={prices.map((p) => p.packagingId)}
              onAdd={(f) => {
                setRemoved((r) => r.filter((id) => id !== f.packagingId));
                setPrices((list) => [...list, { ...f, price: f.base != null ? priceStr(f.base) : "", saved: null }]);
              }}
            />
            {user.priceHistory?.length ? (
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer font-semibold">{t("historyTitle")}</summary>
                <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0 text-[15px]">
                  {user.priceHistory.map((h) => (
                    <li key={h.id}>
                      <span className="num text-muted">
                        {new Intl.DateTimeFormat(locale === "ar" ? "ar-DZ-u-nu-latn" : "fr-DZ", {
                          dateStyle: "short",
                          timeZone: "Africa/Algiers",
                        }).format(new Date(h.at))}
                      </span>{" "}
                      {h.label} :{" "}
                      <span className="num">
                        {h.oldPrice == null ? t("historyAdded") : formatMoney(h.oldPrice, locale)} →{" "}
                        <strong>{h.newPrice == null ? t("historyRemoved") : formatMoney(h.newPrice, locale)}</strong>
                      </span>
                      {h.by ? <span className="text-muted"> · {h.by}</span> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        <div className="min-w-0 flex-1 text-[15px]">
          {error ? (
            <span role="alert" className="font-semibold text-[#991B1B]">
              {error}
            </span>
          ) : notice ? (
            <span role="status" className="font-semibold text-green-800">
              {notice}
            </span>
          ) : null}
        </div>
        <Link href={closeHref} scroll={false} className={buttonClasses("secondary", "md", "text-ink hover:text-ink")}>
          {t("close")}
        </Link>
        {canManage || pricesOn ? (
          <Button type="button" size="lg" onClick={onSave} pending={pending} disabled={!dirty || pending}>
            {t("save")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function AddSpecialPrice({ exclude, onAdd }: { exclude: number[]; onAdd: (f: FormatChoice) => void }) {
  const t = useTranslations("adminUsers.manage");
  const locale = useLocale() as Locale;
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<FormatChoice[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const r = await searchFormatsForPrice(q);
      if (stale) return;
      if (!r.ok) setError(r.error);
      else {
        setError(null);
        setItems(r.items);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q, open]);

  if (!open) {
    return (
      <Button
        type="button"
        variant="secondary"
        className="self-start border-primary text-primary"
        onClick={() => setOpen(true)}
      >
        {t("addSpecial")}
      </Button>
    );
  }
  const shown = q.trim().length < 2 ? [] : items.filter((i) => !exclude.includes(i.packagingId));
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-gray-50 p-3">
      <label htmlFor={`${uid}-s`} className="font-semibold">
        {t("addSearch")}
      </label>
      <div className="flex gap-2">
        <input
          id={`${uid}-s`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className={input}
          autoFocus
          autoComplete="off"
        />
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          {t("close")}
        </Button>
      </div>
      {error ? <p className="m-0 text-[#991B1B]">{error}</p> : null}
      {shown.length ? (
        <ul className="m-0 flex max-h-72 list-none flex-col gap-1 overflow-y-auto p-0">
          {shown.map((f) => (
            <li key={f.packagingId}>
              <button
                type="button"
                onClick={() => {
                  onAdd(f);
                  setQ("");
                  setItems([]);
                  setOpen(false);
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-3 py-2 text-start hover:border-primary"
              >
                <span>
                  <strong>{f.product}</strong> · {f.format}
                </span>
                {f.base != null ? <span className="num text-muted">{formatMoney(f.base, locale)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : q.trim().length >= 2 ? (
        <p className="m-0 text-muted">{t("noResult")}</p>
      ) : null}
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}
