"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import imageCompression from "browser-image-compression";
import { saveSettings, setLogo, type SettingsInput } from "@/app/actions/admin-settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { LOGO_MAX_BYTES, LOGO_TYPES } from "@/lib/logo";
import { createClient } from "@/lib/supabase/client";

/** Big logos are shrunk (same type) before upload; the result must be ≤ 1 MB. */
async function prepareLogo(file: File): Promise<Blob> {
  if (file.size <= LOGO_MAX_BYTES) return file;
  return imageCompression(file, {
    maxWidthOrHeight: 800,
    maxSizeMB: 0.9,
    fileType: file.type,
    useWebWorker: false,
  });
}

function LogoBox({ logoUrl }: { logoUrl: string | null }) {
  const t = useTranslations("adminSettings");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    if (!LOGO_TYPES.includes(file.type)) {
      setMsg({ tone: "error", text: t("errors.logoType") });
      return;
    }
    setBusy(true);
    try {
      const blob = await prepareLogo(file);
      if (blob.size > LOGO_MAX_BYTES) {
        setMsg({ tone: "error", text: t("errors.logoTooBig") });
        return;
      }
      const ext = file.type === "image/png" ? "png" : "jpg";
      const path = `logo-${Date.now()}-${Math.random().toString(36).slice(2, 8).padEnd(4, "0")}.${ext}`;
      const { error } = await createClient()
        .storage.from("branding")
        .upload(path, blob, { contentType: file.type, cacheControl: "31536000", upsert: false });
      if (error) {
        setMsg({ tone: "error", text: t("errors.logoUpload") });
        return;
      }
      const res = await setLogo(path);
      if (!res.ok) {
        setMsg({ tone: "error", text: res.error });
        return;
      }
      // message and new preview appear together, once the page data is fresh
      startRefresh(() => {
        setMsg({ tone: "success", text: t("logoSaved") });
        router.refresh();
      });
    } catch {
      setMsg({ tone: "error", text: t("errors.logoUpload") });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5 rounded-xl border border-line bg-gray-50 p-4">
      <div className="flex h-[104px] w-[204px] shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-gray-400 bg-surface p-2">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo from Supabase Storage
          <img
            src={logoUrl}
            alt={t("logoAlt")}
            className="max-h-full max-w-full object-contain"
            data-testid="logo-preview"
          />
        ) : (
          <span className="text-[15px] text-muted">{t("logoPlaceholder")}</span>
        )}
      </div>
      <div className="flex min-w-[240px] flex-1 flex-col gap-2">
        <strong id="logo-label">{t("logo")}</strong>
        <p className="m-0 text-[15px] text-muted">{t("logoHelp")}</p>
        <div className="flex flex-wrap gap-3">
          <input
            ref={input}
            id="logo-file"
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            aria-labelledby="logo-label"
            onChange={(e) => choose(e.target.files?.[0])}
          />
          <Button pending={busy || refreshing} onClick={() => input.current?.click()}>
            {logoUrl ? t("logoReplace") : t("logoChoose")}
          </Button>
          {logoUrl ? (
            <ConfirmDialog
              trigger={(open) => (
                <Button variant="danger" onClick={open} disabled={busy || refreshing}>
                  {t("logoRemove")}
                </Button>
              )}
              title={t("logoRemoveTitle")}
              description={t("logoRemoveText")}
              confirmLabel={t("logoRemoveConfirm")}
              onConfirm={async () => {
                const res = await setLogo(null);
                if (!res.ok) return res.error;
                startRefresh(() => {
                  setMsg({ tone: "success", text: t("logoRemoved") });
                  router.refresh();
                });
              }}
            />
          ) : null}
        </div>
        {msg ? <Alert tone={msg.tone}>{msg.text}</Alert> : null}
      </div>
    </div>
  );
}

export function SettingsForm({ initial, logoUrl }: { initial: SettingsInput; logoUrl: string | null }) {
  const t = useTranslations("adminSettings");
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; field?: string } | null>(null);
  const dirty = (Object.keys(values) as (keyof SettingsInput)[]).some((k) => values[k] !== saved[k]);

  const set = (k: keyof SettingsInput) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setResult(null);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setResult(null);
    try {
      const res = await saveSettings(values);
      if (res.ok) {
        setSaved(values);
        setResult({ ok: true, text: t("saved") });
        router.refresh();
      } else {
        setResult({ ok: false, text: res.error, field: res.field });
      }
    } finally {
      setPending(false);
    }
  }

  const minError = result && !result.ok && (result.field === "min" || result.field === "min_order_amount");

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5 sm:p-6">
        <h2 className="m-0 text-[22px] font-bold">{t("minTitle")}</h2>
        <Field label={t("minLabel")} htmlFor="s-min" hint={t("minHelp")} error={minError ? result.text : undefined}>
          <div className="flex w-full max-w-80 items-stretch overflow-hidden rounded-[10px] border-2 border-line-strong focus-within:border-primary">
            <input
              id="s-min"
              inputMode="decimal"
              value={values.minOrderAmount}
              onChange={set("minOrderAmount")}
              aria-invalid={minError ? true : undefined}
              aria-describedby="s-min-unit"
              className="num h-12 min-w-0 flex-1 bg-surface px-4 text-[20px] font-semibold outline-none"
              dir="ltr"
            />
            <span id="s-min-unit" className="flex items-center bg-gray-100 px-4 font-semibold text-muted">
              {t("currency")}
            </span>
          </div>
        </Field>
      </section>

      <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5 sm:p-6">
        <h2 className="m-0 text-[22px] font-bold">{t("receiptTitle")}</h2>
        <LogoBox logoUrl={logoUrl} />
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t("companyName")} htmlFor="s-name">
            <Input id="s-name" value={values.companyName} onChange={set("companyName")} maxLength={120} />
          </Field>
          <Field label={t("companyPhone")} htmlFor="s-phone">
            <Input
              id="s-phone"
              type="tel"
              value={values.companyPhone}
              onChange={set("companyPhone")}
              maxLength={60}
              dir="ltr"
              className="rtl:text-end"
            />
          </Field>
        </div>
        <Field label={t("companyAddress")} htmlFor="s-address">
          <Input id="s-address" value={values.companyAddress} onChange={set("companyAddress")} maxLength={300} />
        </Field>
        <Field label={t("companyLegal")} htmlFor="s-legal" hint={t("companyLegalHelp")}>
          <Textarea
            id="s-legal"
            value={values.companyLegal}
            onChange={set("companyLegal")}
            placeholder={t("companyLegalPlaceholder")}
            maxLength={600}
          />
        </Field>
        <Field label={t("receiptFooter")} htmlFor="s-footer">
          <Input id="s-footer" value={values.receiptFooter} onChange={set("receiptFooter")} maxLength={300} />
        </Field>
        <p className="m-0 text-[15px] text-muted">{t("sampleHint")}</p>
        <a
          href="/admin/parametres/exemple-bon"
          target="_blank"
          rel="noopener"
          className="self-start font-semibold text-primary underline underline-offset-2"
        >
          {t("sample")}
        </a>
      </section>

      {result && !minError ? <Alert tone={result.ok ? "success" : "error"}>{result.text}</Alert> : null}

      <div className="flex flex-wrap justify-end gap-3">
        <Button
          variant="secondary"
          disabled={!dirty || pending}
          onClick={() => {
            setValues(saved);
            setResult(null);
          }}
        >
          {t("cancel")}
        </Button>
        <Button type="submit" size="lg" pending={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
