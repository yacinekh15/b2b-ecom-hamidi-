"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { checkPermission } from "@/lib/auth";
import { LOGO_MAX_BYTES, LOGO_PATH_RE } from "@/lib/logo";
import { imageUrl, isR2Key } from "@/lib/images";
import { deleteR2Files } from "@/lib/r2-server";
import { createClient } from "@/lib/supabase/server";

/*
 * Paramètres (settings.manage). app_settings is one row; RLS lets only
 * settings.manage update it. The logo file is uploaded from the browser
 * to R2 (link from the r2-sign Edge Function), then recorded here.
 */

type Result = { ok: true } | { ok: false; error: string; field?: string };

async function guard() {
  const loc = (await getLocale()) as Locale;
  const t = await getTranslations({ locale: loc, namespace: "adminSettings.errors" });
  const auth = await checkPermission("settings.manage");
  return auth.ok ? { ok: true as const, t } : { ok: false as const, error: t("notAllowed") };
}

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const settingsSchema = z.object({
  min_order_amount: z.number().finite().min(0).max(100_000_000),
  company_name: text(120),
  company_phone: text(60),
  company_address: text(300),
  company_legal: text(600),
  receipt_footer: text(300),
});

export type SettingsInput = {
  minOrderAmount: string;
  companyName: string;
  companyPhone: string;
  companyAddress: string;
  companyLegal: string;
  receiptFooter: string;
};

/** "1 500,50" / "1500.5" → 1500.5 (null when not a number). */
function parseAmount(v: string) {
  const s = v.replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

export async function saveSettings(input: SettingsInput): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  const amount = parseAmount(String(input.minOrderAmount ?? ""));
  if (amount === null) return { ok: false, error: g.t("amountInvalid"), field: "min" };
  const parsed = settingsSchema.safeParse({
    min_order_amount: amount,
    company_name: String(input.companyName ?? ""),
    company_phone: String(input.companyPhone ?? ""),
    company_address: String(input.companyAddress ?? ""),
    company_legal: String(input.companyLegal ?? ""),
    receipt_footer: String(input.receiptFooter ?? ""),
  });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    return { ok: false, error: field === "min_order_amount" ? g.t("amountInvalid") : g.t("tooLong"), field };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", true)
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("app_settings", error);
    return { ok: false, error: g.t("generic") };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Records an uploaded logo (or removes it with path = null) and deletes the
 * previous file. The new file is checked here too: PNG or JPEG, 1 MB max.
 */
export async function setLogo(path: string | null): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  if (path !== null && (typeof path !== "string" || !LOGO_PATH_RE.test(path))) {
    return { ok: false, error: g.t("generic") };
  }
  const supabase = await createClient();
  const removeFile = async (p: string) => {
    if (isR2Key(p)) await deleteR2Files([p]);
    else await supabase.storage.from("branding").remove([p]);
  };

  if (path) {
    // Read the uploaded file back from its public URL: PNG or JPEG, 1 MB max
    let file: Blob | null = null;
    try {
      const res = await fetch(imageUrl(path), { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (res.ok) file = await res.blob();
    } catch {}
    if (!file) return { ok: false, error: g.t("logoUpload") };
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    const jpg = head[0] === 0xff && head[1] === 0xd8;
    if (file.size > LOGO_MAX_BYTES || !(png || jpg)) {
      await removeFile(path);
      return { ok: false, error: g.t(file.size > LOGO_MAX_BYTES ? "logoTooBig" : "logoType") };
    }
  }

  const { data: before } = await supabase.from("app_settings").select("logo_path").maybeSingle();
  const { data, error } = await supabase
    .from("app_settings")
    .update({ logo_path: path, updated_at: new Date().toISOString() })
    .eq("id", true)
    .select("id");
  if (error || !data?.length) {
    if (error) console.error("app_settings logo", error);
    if (path) await removeFile(path);
    return { ok: false, error: g.t("generic") };
  }
  const old = before?.logo_path;
  if (old && old !== path) await removeFile(old);
  revalidatePath("/", "layout");
  return { ok: true };
}
