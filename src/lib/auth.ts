import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Permission, Role } from "@/lib/permissions";

export type Viewer = {
  id: string;
  username: string;
  role: Role;
  fullName: string | null;
  companyName: string | null;
  phone: string | null;
  address: string | null;
  preferredLang: "fr" | "ar";
  isActive: boolean;
  mustChangePassword: boolean;
  permissions: Permission[];
  isStaff: boolean;
  isSuperAdmin: boolean;
};

/**
 * The logged-in user, read once per request (React cache).
 * Identity comes from the verified JWT (getClaims), the rest from the DB.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const id = claims?.claims?.sub as string | undefined;
  if (!id) return null;

  const [{ data: profile }, { data: perms }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, username, role, full_name, company_name, phone, address, preferred_lang, is_active, must_change_password",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.rpc("my_permissions"),
  ]);
  if (!profile) return null; // auth user without a profile: treat as logged out

  return {
    id,
    username: profile.username,
    role: profile.role,
    fullName: profile.full_name,
    companyName: profile.company_name,
    phone: profile.phone,
    address: profile.address,
    preferredLang: profile.preferred_lang === "ar" ? "ar" : "fr",
    isActive: profile.is_active,
    mustChangePassword: profile.must_change_password,
    permissions: (perms ?? []) as string[] as Permission[],
    isStaff: profile.role !== "client",
    isSuperAdmin: profile.role === "super_admin",
  };
});

export function can(viewer: Viewer | null, permission: Permission) {
  return !!viewer && viewer.isActive && viewer.permissions.includes(permission);
}

/**
 * For pages any visitor may open: returns the viewer (or null), but sends
 * inactive users to sign-out and first-login users to the password page.
 */
export async function getViewerForPage() {
  const viewer = await getViewer();
  if (viewer && !viewer.isActive) redirect("/deconnexion?raison=inactif");
  if (viewer?.mustChangePassword) redirect("/premiere-connexion");
  return viewer;
}

/** Pages and actions that need a logged-in, active user. */
export async function requireViewer(next?: string) {
  const viewer = await getViewerForPage();
  if (!viewer) redirect("/connexion" + (next ? `?suivant=${encodeURIComponent(next)}` : ""));
  return viewer;
}

/** Pages that need one permission; others get the "not allowed" page. */
export async function requirePermission(permission: Permission, next?: string) {
  const viewer = await requireViewer(next);
  if (!can(viewer, permission)) redirect("/acces-refuse");
  return viewer;
}

export async function requireSuperAdmin(next?: string) {
  const viewer = await requireViewer(next);
  if (!viewer.isSuperAdmin) redirect("/acces-refuse");
  return viewer;
}

/** Server actions: same checks, but return an error instead of redirecting. */
export async function checkPermission(
  permission: Permission | "super_admin",
): Promise<{ ok: true; viewer: Viewer } | { ok: false; error: "auth" | "forbidden" }> {
  const viewer = await getViewer();
  if (!viewer || !viewer.isActive || viewer.mustChangePassword) return { ok: false, error: "auth" };
  if (permission === "super_admin" ? !viewer.isSuperAdmin : !can(viewer, permission)) {
    return { ok: false, error: "forbidden" };
  }
  return { ok: true, viewer };
}

/** Narrow, serializable view of the user for client components. */
export function toClientViewer(viewer: Viewer | null) {
  if (!viewer) return null;
  return {
    id: viewer.id,
    username: viewer.username,
    role: viewer.role,
    displayName: viewer.companyName ?? viewer.fullName ?? viewer.username,
    permissions: viewer.permissions,
    isStaff: viewer.isStaff,
    isSuperAdmin: viewer.isSuperAdmin,
  };
}
