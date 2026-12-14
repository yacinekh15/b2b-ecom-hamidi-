"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { checkPermission } from "@/lib/auth";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { normalizeSearch } from "@/lib/normalize";
import type { Permission } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

/*
 * Accounts are created and changed by the "admin-users" Edge Function
 * (it holds the service_role key; this app never does). We call it with the
 * user's own access token, and it re-checks the caller's permissions.
 * Discounts and special prices go through the database with RLS
 * (prices.clients).
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type T = Awaited<ReturnType<typeof getTranslations<"adminUsers.errors">>>;

async function guard(
  permission: Permission | "super_admin",
): Promise<{ ok: true; loc: Locale; t: T } | { ok: false; error: string }> {
  const loc = (await getLocale()) as Locale;
  const t = await getTranslations({ locale: loc, namespace: "adminUsers.errors" });
  const auth = await checkPermission(permission);
  if (!auth.ok) return { ok: false, error: auth.error === "auth" ? t("session") : t("notAllowed") };
  return { ok: true, loc, t };
}

/** The Edge Function answers in French; give the user a sentence in their language. */
function edgeError(message: string, t: T) {
  if (message.includes("existe déjà")) return t("usernameTaken");
  if (message.startsWith("Nom d'utilisateur")) return t("usernameInvalid");
  if (message.includes("propre compte")) return t("self");
  if (/Permission refusée|super admin|Non connecté|Session invalide/i.test(message)) return t("notAllowed");
  return t("generic");
}

async function callAdminUsers(body: Record<string, unknown>, t: T): Promise<Result<{ data: Record<string, unknown> }>> {
  const supabase = await createClient();
  const { data: s } = await supabase.auth.getSession();
  const token = s.session?.access_token;
  if (!token) return { ok: false, error: t("session") };
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-users`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || data.ok !== true) {
      console.error("admin-users", res.status, data.error);
      return { ok: false, error: edgeError(String(data.error ?? ""), t) };
    }
    return { ok: true, data };
  } catch (e) {
    console.error("admin-users", e);
    return { ok: false, error: t("generic") };
  }
}

const text = (max: number) => z.string().trim().max(max);
const contact = z.object({
  company_name: text(120),
  full_name: text(120),
  phone: text(30),
  address: text(400),
});

// ---------- Create ------------------------------------------------------

const createInput = contact.extend({
  role: z.enum(["client", "worker"]),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/),
});

export async function createUserAccount(
  input: z.input<typeof createInput>,
): Promise<Result<{ id: string; username: string; password: string }>> {
  const g = await guard(input.role === "worker" ? "super_admin" : "users.create_client");
  if (!g.ok) return g;
  const parsed = createInput.safeParse(input);
  if (!parsed.success) {
    const bad = parsed.error.issues.some((i) => i.path[0] === "username");
    return { ok: false, error: bad ? g.t("usernameInvalid") : g.t("generic") };
  }
  const v = parsed.data;
  if (v.role === "client" && !v.company_name && !v.full_name) return { ok: false, error: g.t("nameRequired") };
  if (v.role === "worker" && !v.full_name) return { ok: false, error: g.t("nameRequired") };
  const r = await callAdminUsers({ action: "create", ...v }, g.t);
  if (!r.ok) return r;
  revalidatePath("/admin/clients");
  return {
    ok: true,
    id: String(r.data.user_id),
    username: String(r.data.username),
    password: String(r.data.temp_password),
  };
}

// ---------- Manage ------------------------------------------------------

async function roleOf(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("role").eq("id", id).maybeSingle();
  return data?.role ?? null;
}

/** Clients: users.create_client. Employees: super admin. */
async function guardFor(id: string) {
  if (!z.uuid().safeParse(id).success) {
    const g = await guard("users.view");
    return g.ok ? { ok: false as const, error: g.t("generic") } : g;
  }
  const role = await roleOf(id);
  if (role === "super_admin" || role === null) {
    const g = await guard("super_admin");
    return g.ok ? { ok: false as const, error: g.t("notAllowed") } : g;
  }
  return guard(role === "worker" ? "super_admin" : "users.create_client");
}

const priceText = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s  ]/g, "").replace(",", "."))
  .pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/))
  .transform(Number);

const saveInput = z.object({
  contact: contact.optional(),
  discount: z.string().max(10).optional(),
  prices: z
    .object({
      upsert: z.array(z.object({ packagingId: z.number().int().positive(), price: z.string().max(20) })).max(500),
      remove: z.array(z.number().int().positive()).max(500),
    })
    .optional(),
});

/**
 * "Enregistrer" in the manage panel: contact details (Edge Function), then
 * discount and special prices (prices.clients). Stops at the first error.
 */
export async function saveUser(id: string, input: z.input<typeof saveInput>): Promise<Result> {
  const parsed = saveInput.safeParse(input);
  const loc = (await getLocale()) as Locale;
  const t = await getTranslations({ locale: loc, namespace: "adminUsers.errors" });
  if (!parsed.success) return { ok: false, error: t("generic") };
  const v = parsed.data;

  if (v.contact) {
    const g = await guardFor(id);
    if (!g.ok) return g;
    const r = await callAdminUsers({ action: "update_profile", user_id: id, ...v.contact }, g.t);
    if (!r.ok) return r;
  }

  if (v.discount !== undefined || v.prices) {
    const g = await guard("prices.clients");
    if (!g.ok) return g;
    if ((await roleOf(id)) !== "client") return { ok: false, error: t("generic") };
    const supabase = await createClient();

    if (v.discount !== undefined) {
      const d = Number(v.discount.trim().replace(",", ".") || "0");
      if (!Number.isFinite(d) || d < 0 || d > 100) return { ok: false, error: t("discountInvalid") };
      const { error } = await supabase.rpc("set_client_discount", {
        p_client: id,
        p_percent: Math.round(d * 100) / 100,
      });
      if (error) {
        console.error("discount", error);
        return { ok: false, error: t("generic") };
      }
    }

    if (v.prices) {
      const rows = [];
      for (const p of v.prices.upsert) {
        const price = priceText.safeParse(p.price);
        if (!price.success) return { ok: false, error: t("priceInvalid") };
        rows.push({ client_id: id, packaging_id: p.packagingId, price: price.data });
      }
      if (rows.length) {
        const { error } = await supabase.from("client_prices").upsert(rows, { onConflict: "client_id,packaging_id" });
        if (error) {
          console.error("client_prices upsert", error);
          return { ok: false, error: t("generic") };
        }
      }
      if (v.prices.remove.length) {
        const { error } = await supabase
          .from("client_prices")
          .delete()
          .eq("client_id", id)
          .in("packaging_id", v.prices.remove);
        if (error) {
          console.error("client_prices delete", error);
          return { ok: false, error: t("generic") };
        }
      }
    }
  }

  revalidatePath("/admin/clients");
  return { ok: true };
}

export async function resetUserPassword(id: string): Promise<Result<{ password: string }>> {
  const g = await guardFor(id);
  if (!g.ok) return g;
  const r = await callAdminUsers({ action: "reset_password", user_id: id }, g.t);
  if (!r.ok) return r;
  revalidatePath("/admin/clients");
  return { ok: true, password: String(r.data.temp_password) };
}

export async function setUserActive(id: string, active: boolean): Promise<Result> {
  const g = await guardFor(id);
  if (!g.ok) return g;
  const r = await callAdminUsers({ action: "set_active", user_id: id, active }, g.t);
  if (!r.ok) return r;
  revalidatePath("/admin/clients");
  return { ok: true };
}

// ---------- Formats for a special price -----------------------------------

export type FormatChoice = {
  packagingId: number;
  product: string;
  sku: string | null;
  format: string;
  base: number | null;
};

export async function searchFormatsForPrice(query: string): Promise<Result<{ items: FormatChoice[] }>> {
  const g = await guard("prices.clients");
  if (!g.ok) return g;
  const q = normalizeSearch(query).slice(0, 60);
  if (q.length < 2) return { ok: true, items: [] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, sku, name_fr, name_ar, product_packagings ( id, label_fr, label_ar, position, packaging_prices ( wholesale_price ) )",
    )
    .ilike("search_text", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    .order("name_fr")
    .limit(8);
  if (error) return { ok: false, error: g.t("generic") };
  const ar = g.loc === "ar";
  const items = (data ?? []).flatMap((p) =>
    [...p.product_packagings]
      .sort((a, b) => a.position - b.position)
      .map((k) => ({
        packagingId: k.id,
        product: ar ? p.name_ar : p.name_fr,
        sku: p.sku,
        format: ar ? k.label_ar : k.label_fr,
        base: k.packaging_prices ? Number(k.packaging_prices.wholesale_price) : null,
      })),
  );
  return { ok: true, items };
}
