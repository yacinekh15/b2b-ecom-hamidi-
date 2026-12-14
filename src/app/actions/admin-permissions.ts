"use server";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { checkPermission } from "@/lib/auth";
import { PERMISSIONS, ROLE_PERMISSIONS, type Permission } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

/*
 * Permissions screen (super admin only). Writes role_permissions and
 * user_permission_overrides; RLS also allows these tables to the super
 * admin only. Changes apply on the users' next page load.
 */

type Result = { ok: true } | { ok: false; error: string };

async function guard() {
  const loc = (await getLocale()) as Locale;
  const t = await getTranslations({ locale: loc, namespace: "adminPermissions.errors" });
  const auth = await checkPermission("super_admin");
  return auth.ok ? { ok: true as const, t } : { ok: false as const, error: t("notAllowed") };
}

const permission = z.enum(PERMISSIONS);

export async function setRolePermission(role: "client" | "worker", key: Permission, allowed: boolean): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  if (!z.enum(["client", "worker"]).safeParse(role).success || !permission.safeParse(key).success) {
    return { ok: false, error: g.t("generic") };
  }
  if (!ROLE_PERMISSIONS[role].includes(key)) return { ok: false, error: g.t("generic") };
  const supabase = await createClient();
  const { error } = await supabase
    .from("role_permissions")
    .upsert({ role, permission_key: key, allowed: allowed === true }, { onConflict: "role,permission_key" });
  if (error) {
    console.error("role_permissions", error);
    return { ok: false, error: g.t("generic") };
  }
  revalidatePath("/admin/permissions");
  return { ok: true };
}

/** "role" = like the role (row deleted), "allow" / "deny" = exception for this worker. */
export async function setOverride(userId: string, key: Permission, choice: "role" | "allow" | "deny"): Promise<Result> {
  const g = await guard();
  if (!g.ok) return g;
  if (!z.uuid().safeParse(userId).success || !permission.safeParse(key).success) {
    return { ok: false, error: g.t("generic") };
  }
  const supabase = await createClient();
  const { data: target } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (target?.role !== "worker") return { ok: false, error: g.t("generic") };

  const { error } =
    choice === "role"
      ? await supabase.from("user_permission_overrides").delete().eq("user_id", userId).eq("permission_key", key)
      : await supabase
          .from("user_permission_overrides")
          .upsert(
            { user_id: userId, permission_key: key, allowed: choice === "allow" },
            { onConflict: "user_id,permission_key" },
          );
  if (error) {
    console.error("overrides", error);
    return { ok: false, error: g.t("generic") };
  }
  revalidatePath("/admin/permissions");
  return { ok: true };
}
