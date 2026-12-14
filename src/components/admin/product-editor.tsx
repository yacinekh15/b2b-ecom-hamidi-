"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { saveProduct, type ProductInput } from "@/app/actions/admin-products";
import type { Locale } from "@/i18n/config";
import type { AdminCategory, EditorProduct } from "@/lib/admin-products";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type FormatRow = {
  key: string;
  id: number | null;
  label_fr: string;
  label_ar: string;
  units: string;
  price: string;
  is_active: boolean;
  in_stock: boolean;
};

type State = {
  sku: string;
  category_id: string;
  base_unit_fr: string;
  base_unit_ar: string;
  is_active: boolean;
  name_fr: string;
  name_ar: string;
  description_fr: string;
  description_ar: string;
  formats: FormatRow[];
};

let seq = 0;
const newKey = () => `n${++seq}`;

function toState(p: EditorProduct | null): State {
  return {
    sku: p?.sku ?? "",
    category_id: p?.category_id ? String(p.category_id) : "",
    base_unit_fr: p?.base_unit_fr ?? "",
    base_unit_ar: p?.base_unit_ar ?? "",
    is_active: p?.is_active ?? true,
    name_fr: p?.name_fr ?? "",
    name_ar: p?.name_ar ?? "",
    description_fr: p?.description_fr ?? "",
    description_ar: p?.description_ar ?? "",
    formats: p
      ? p.formats.map((f) => ({
          key: `f${f.id}`,
          id: f.id,
          label_fr: f.label_fr,
          label_ar: f.label_ar,
          units: String(f.units_per_pack),
          price: f.price.replace(".", ","),
          is_active: f.is_active,
          in_stock: f.in_stock,
        }))
      : [
          {
            key: newKey(),
            id: null,
            label_fr: "",
            label_ar: "",
            units: "1",
            price: "",
            is_active: true,
            in_stock: true,
          },
        ],
  };
}

/** "1 380,50" / "1380.5" → 1380.5 for the hint only (the database checks the real value). */
function readPrice(s: string) {
  const v = s.replace(/[\s  ]/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(v) ? Number(v) : null;
}

const input = "h-12 w-full rounded-[10px] border-2 border-line-strong bg-surface px-3.5";
const card = "flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5 md:p-6";

export function ProductEditor({
  product,
  categories,
  photos,
  history,
  lastChange,
}: {
  product: EditorProduct | null;
  categories: AdminCategory[];
  photos: ReactNode;
  history: ReactNode;
  lastChange: ReactNode;
}) {
  const t = useTranslations("adminProducts.editor");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const uid = useId();

  const [initial, setInitial] = useState(() => toState(product));
  const [s, setS] = useState(initial);
  const [seen, setSeen] = useState(product);
  if (seen !== product) {
    // fresh data after saving / refresh
    const next = toState(product);
    setSeen(product);
    setInitial(next);
    setS(next);
  }
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dirty = JSON.stringify(s) !== JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof State>(k: K, v: State[K]) => {
    setSaved(false);
    setS((x) => ({ ...x, [k]: v }));
  };
  const setFormat = (key: string, patch: Partial<FormatRow>) => {
    setSaved(false);
    setS((x) => ({ ...x, formats: x.formats.map((f) => (f.key === key ? { ...f, ...patch } : f)) }));
  };

  async function onSave() {
    setError(null);
    setSaved(false);
    setPending(true);
    const payload: ProductInput = {
      id: product?.id ?? null,
      updated_at: product?.updated_at ?? null,
      sku: s.sku,
      category_id: s.category_id ? Number(s.category_id) : null,
      name_fr: s.name_fr,
      name_ar: s.name_ar,
      description_fr: s.description_fr,
      description_ar: s.description_ar,
      base_unit_fr: s.base_unit_fr,
      base_unit_ar: s.base_unit_ar,
      is_active: s.is_active,
      formats: s.formats.map((f) => ({
        id: f.id,
        label_fr: f.label_fr,
        label_ar: f.label_ar,
        units_per_pack: /^\d{1,6}$/.test(f.units.trim()) ? Number(f.units.trim()) : 0,
        price: f.price,
        is_active: f.is_active,
        in_stock: f.in_stock,
      })),
    };
    const r = await saveProduct(payload);
    setPending(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    if (!product) {
      setInitial(s); // no "unsaved changes" warning on the way out
      router.push(`/admin/produits/${r.id}?cree=1`);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  // Unit name next to "Contient" ("12 bouteilles"), in the screen's language
  const unitName = (locale === "ar" ? s.base_unit_ar : s.base_unit_fr).trim() || t("unitDefault");
  const unit = (n: string) => (locale === "fr" && n !== "1" && !/[sxz]$/i.test(unitName) ? `${unitName}s` : unitName);

  return (
    <form
      className="flex flex-col gap-5 pb-4"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave();
      }}
      noValidate
    >
      {/* 1. Informations */}
      <section className={card} aria-labelledby={`${uid}-s1`}>
        <h2 id={`${uid}-s1`} className="m-0 text-[22px] font-bold">
          {t("s1")}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field id={`${uid}-sku`} label={t("sku")} hint={t("skuHint")}>
            <input
              id={`${uid}-sku`}
              value={s.sku}
              onChange={(e) => set("sku", e.target.value)}
              className={input}
              dir="ltr"
              maxLength={40}
              autoComplete="off"
              required
            />
          </Field>
          <Field id={`${uid}-cat`} label={t("category")}>
            <select
              id={`${uid}-cat`}
              value={s.category_id}
              onChange={(e) => set("category_id", e.target.value)}
              className={input}
            >
              <option value="">{t("noCategory")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${uid}-ufr`} label={t("unitFr")} hint={t("unitHint")}>
            <input
              id={`${uid}-ufr`}
              value={s.base_unit_fr}
              onChange={(e) => set("base_unit_fr", e.target.value)}
              className={input}
              dir="ltr"
              maxLength={60}
            />
          </Field>
          <Field id={`${uid}-uar`} label={t("unitAr")}>
            <input
              id={`${uid}-uar`}
              value={s.base_unit_ar}
              onChange={(e) => set("base_unit_ar", e.target.value)}
              className={input}
              dir="rtl"
              lang="ar"
              maxLength={60}
            />
          </Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            checked={s.is_active}
            onChange={(e) => set("is_active", e.target.checked)}
            className="size-6 accent-primary"
          />
          {t("visible")}
        </label>
        {!s.is_active ? <p className="m-0 -mt-2 text-[15px] text-muted">{t("hiddenHint")}</p> : null}
      </section>

      {/* 2. Nom et description */}
      <section className={card} aria-labelledby={`${uid}-s2`}>
        <h2 id={`${uid}-s2`} className="m-0 text-[22px] font-bold">
          {t("s2")}
        </h2>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-4" lang="fr" dir="ltr">
            <div className="text-[16px] font-semibold text-muted">Français</div>
            <Field id={`${uid}-nfr`} label={t("nameFr")}>
              <input
                id={`${uid}-nfr`}
                value={s.name_fr}
                onChange={(e) => set("name_fr", e.target.value)}
                className={input}
                maxLength={200}
                required
              />
            </Field>
            <Field id={`${uid}-dfr`} label={t("descFr")}>
              <textarea
                id={`${uid}-dfr`}
                value={s.description_fr}
                onChange={(e) => set("description_fr", e.target.value)}
                className={cn(input, "h-auto min-h-[120px] py-3")}
                maxLength={4000}
              />
            </Field>
          </div>
          <div className="flex flex-col gap-4" lang="ar" dir="rtl">
            <div className="text-[16px] font-semibold text-muted">العربية</div>
            <Field id={`${uid}-nar`} label={t("nameAr")}>
              <input
                id={`${uid}-nar`}
                value={s.name_ar}
                onChange={(e) => set("name_ar", e.target.value)}
                className={input}
                maxLength={200}
                required
              />
            </Field>
            <Field id={`${uid}-dar`} label={t("descAr")}>
              <textarea
                id={`${uid}-dar`}
                value={s.description_ar}
                onChange={(e) => set("description_ar", e.target.value)}
                className={cn(input, "h-auto min-h-[120px] py-3")}
                maxLength={4000}
              />
            </Field>
          </div>
        </div>
      </section>

      {/* 3. Photos */}
      <section className={card} aria-labelledby={`${uid}-s3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id={`${uid}-s3`} className="m-0 text-[22px] font-bold">
            {t("s3")}
          </h2>
          {product ? <span className="text-[15px] text-muted">{t("photosHint")}</span> : null}
        </div>
        {product ? photos : <p className="m-0 text-muted">{t("photosAfterCreate")}</p>}
      </section>

      {/* 4. Formats de vente et prix */}
      <section className={card} aria-labelledby={`${uid}-s4`}>
        <h2 id={`${uid}-s4`} className="m-0 text-[22px] font-bold">
          {t("s4")}
        </h2>
        <p className="m-0 text-[16px]">{t.rich("formatsHelp", { b: (c) => <strong>{c}</strong> })}</p>
        <div
          className="hidden gap-3 border-b border-line pb-2 text-[15px] font-semibold text-muted md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.4fr)_64px_120px_130px]"
          aria-hidden
        >
          <span>{t("fLabel")}</span>
          <span>{t("fLabelAr")}</span>
          <span>{t("fUnits")}</span>
          <span>{t("fPrice")}</span>
          <span>{t("fVisible")}</span>
          <span>{t("fStock")}</span>
          <span />
        </div>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {s.formats.map((f, i) => {
            const p = readPrice(f.price);
            const n = /^\d{1,6}$/.test(f.units.trim()) ? Number(f.units.trim()) : 0;
            const name = f.label_fr || t("formatN", { n: i + 1 });
            return (
              <li
                key={f.key}
                data-format={i}
                className="grid grid-cols-2 items-start gap-3 rounded-xl border border-line p-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.5fr)_minmax(0,1.4fr)_64px_120px_130px] md:rounded-none md:border-0 md:border-b md:p-0 md:pb-3"
              >
                <MiniField label={t("fLabel")} className="max-md:col-span-2">
                  <input
                    value={f.label_fr}
                    onChange={(e) => setFormat(f.key, { label_fr: e.target.value })}
                    className={input}
                    placeholder={t("fLabelPh")}
                    aria-label={t("fLabelAria", { n: i + 1 })}
                    maxLength={80}
                  />
                </MiniField>
                <MiniField label={t("fLabelAr")} className="max-md:col-span-2">
                  <input
                    value={f.label_ar}
                    onChange={(e) => setFormat(f.key, { label_ar: e.target.value })}
                    className={input}
                    dir="rtl"
                    lang="ar"
                    aria-label={t("fLabelArAria", { name })}
                    maxLength={80}
                  />
                </MiniField>
                <MiniField label={t("fUnits")} className="max-md:col-span-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={f.units}
                      onChange={(e) => setFormat(f.key, { units: e.target.value })}
                      className={cn(input, "num w-[72px] shrink-0 text-center")}
                      inputMode="numeric"
                      aria-label={t("fUnitsAria", { name })}
                      maxLength={6}
                    />
                    <span className="min-w-0 text-[15px] break-words text-muted">{unit(f.units.trim())}</span>
                  </div>
                </MiniField>
                <MiniField label={t("fPrice")} className="max-md:col-span-2">
                  <div className="flex h-12 items-center rounded-[10px] border-2 border-line-strong bg-surface pe-3 focus-within:outline-3 focus-within:outline-offset-1 focus-within:outline-[#F59E0B]">
                    <input
                      value={f.price}
                      onChange={(e) => setFormat(f.key, { price: e.target.value })}
                      className="num h-full w-full min-w-0 rounded-[10px] border-0 bg-transparent px-3 text-end font-semibold outline-none"
                      inputMode="decimal"
                      aria-label={t("fPriceAria", { name })}
                      maxLength={20}
                    />
                    <span className="text-muted">{locale === "ar" ? "دج" : "DA"}</span>
                  </div>
                  {p != null && n > 1 ? (
                    <span className="text-[14px] break-words text-muted">
                      {t("perUnit", { price: formatMoney(p / n, locale), unit: unitName })}
                    </span>
                  ) : null}
                </MiniField>
                <MiniField label={t("fVisible")}>
                  <label className="flex h-12 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={f.is_active}
                      onChange={(e) => setFormat(f.key, { is_active: e.target.checked })}
                      className="size-6 accent-primary"
                      aria-label={t("fVisibleAria", { name })}
                    />
                  </label>
                </MiniField>
                <MiniField label={t("fStock")}>
                  <button
                    type="button"
                    aria-pressed={f.in_stock}
                    aria-label={t("fStockAria", { name })}
                    onClick={() => setFormat(f.key, { in_stock: !f.in_stock })}
                    className={cn(
                      "h-12 min-w-[110px] rounded-[10px] border-2 px-3 font-semibold",
                      f.in_stock
                        ? "border-green-700 bg-[#DCFCE7] text-[#166534]"
                        : "border-amber-600 bg-[#FEF3C7] text-[#92400E]",
                    )}
                  >
                    {f.in_stock ? t("inStock") : t("outOfStock")}
                  </button>
                </MiniField>
                <div className="flex items-end max-md:col-span-2 md:h-full md:items-start md:pt-0">
                  <ConfirmDialog
                    trigger={(open) => (
                      <Button
                        type="button"
                        variant="danger"
                        size="md"
                        onClick={open}
                        disabled={s.formats.length === 1}
                        aria-label={t("fDeleteAria", { name })}
                      >
                        {t("fDelete")}
                      </Button>
                    )}
                    title={t("fDeleteTitle", { name })}
                    description={f.id ? t("fDeleteDesc") : undefined}
                    confirmLabel={t("fDeleteYes")}
                    cancelLabel={t("fDeleteNo")}
                    onConfirm={() => {
                      setSaved(false);
                      setS((x) => ({ ...x, formats: x.formats.filter((y) => y.key !== f.key) }));
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <div>
          <Button
            type="button"
            variant="secondary"
            className="border-primary text-primary"
            onClick={() =>
              set("formats", [
                ...s.formats,
                {
                  key: newKey(),
                  id: null,
                  label_fr: "",
                  label_ar: "",
                  units: "",
                  price: "",
                  is_active: true,
                  in_stock: true,
                },
              ])
            }
          >
            {t("addFormat")}
          </Button>
        </div>
      </section>

      {product ? history : null}

      {/* Sticky save bar */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-3 rounded-[14px] border-2 border-primary bg-surface p-3 shadow-lg md:px-5">
        <div className="min-w-0 flex-1 text-[15px] text-muted">
          {error ? (
            <span role="alert" className="font-semibold text-[#991B1B]">
              {error}
            </span>
          ) : saved && !dirty ? (
            <span role="status" className="font-semibold text-green-800">
              {t("saved")}
            </span>
          ) : dirty ? (
            <span className="font-semibold text-[#92400E]">{t("unsaved")}</span>
          ) : (
            lastChange
          )}
        </div>
        {product ? (
          <Button
            type="button"
            variant="secondary"
            disabled={!dirty || pending}
            onClick={() => {
              setS(initial);
              setError(null);
            }}
          >
            {t("cancel")}
          </Button>
        ) : (
          <Link href="/admin/produits" className={buttonClasses("secondary", "md", "text-ink hover:text-ink")}>
            {t("cancel")}
          </Link>
        )}
        <Button type="submit" size="lg" pending={pending} disabled={pending || (!!product && !dirty)}>
          {product ? t("save") : t("create")}
        </Button>
      </div>
    </form>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children}
      {hint ? <span className="text-[14px] text-muted">{hint}</span> : null}
    </div>
  );
}

/** Column label shown above each cell on phones only (the table header shows it on wide screens). */
function MiniField({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-[14px] font-semibold text-muted md:hidden" aria-hidden>
        {label}
      </span>
      {children}
    </div>
  );
}
