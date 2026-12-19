"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { z } from "zod";
import { LOCALE_COOKIE } from "@/i18n/config";
import { getViewer } from "@/lib/auth";
import { SUPABASE_ANON_KEY, SUPABASE_URL, usernameToEmail } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { passwordChecks } from "@/app/(auth)/premiere-connexion/rules";

export type ProfileState = { ok?: boolean; error?: "phone" | "tooLong" | "session" | "generic"; at?: number };

const profileSchema = z.object({
  fullName: z.string().trim().max(100),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(300),
  lang: z.enum(["fr", "ar"]),
});

/**
 * A user edits their own name, phone, delivery address and language.
 * The database only lets a user change these columns on their own row
 * (company name, username, role and discount stay with the staff).
 */
export async function updateMyProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const viewer = await getViewer();
  if (!viewer || !viewer.isActive || viewer.mustChangePassword) return { error: "session" };

  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName") ?? "",
    phone: formData.get("phone") ?? "",
    address: formData.get("address") ?? "",
    lang: formData.get("lang"),
  });
  if (!parsed.success) return { error: "tooLong" };
  const { fullName, phone, address, lang } = parsed.data;
  if (phone && !/^\+?[0-9][0-9 .()-]{5,24}$/.test(phone)) return { error: "phone" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: fullName || null, phone: phone || null, address: address || null, preferred_lang: lang })
    .eq("id", viewer.id);
  if (error) {
    console.error("profile update failed", error.code, error.message);
    return { error: "generic" };
  }
  (await cookies()).set(LOCALE_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export type PasswordState = {
  ok?: boolean;
  error?: "current" | "rules" | "same" | "weak" | "rate" | "session" | "generic";
  at?: number;
};

/** Change one's own password: the current one is checked first. */
export async function changeMyPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const current = String(formData.get("current") ?? "");
  const p1 = String(formData.get("password") ?? "");
  const p2 = String(formData.get("password2") ?? "");

  const viewer = await getViewer();
  if (!viewer || !viewer.isActive || viewer.mustChangePassword) return { error: "session" };

  const c = passwordChecks(p1, p2);
  if (!current || !c.length || !c.digit || !c.same || p1.length > 72) return { error: "rules" };
  if (p1 === current) return { error: "same" };

  // Same idea as the login form: slow down guessing of the current password
  if (!rateLimit(`pw:${viewer.id}`, 5, 15 * 60_000).ok) return { error: "rate" };

  // Check the current password on a separate client that keeps no session,
  // so the user's own session cookies are not touched.
  const check = createPlainClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: wrong } = await check.auth.signInWithPassword({
    email: usernameToEmail(viewer.username),
    password: current,
  });
  if (wrong) return { error: "current" };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: p1 });
  if (error) {
    if (error.code === "same_password") return { error: "same" };
    if (error.code === "weak_password") return { error: "weak" };
    if (error.status === 401 || error.code === "session_not_found") return { error: "session" };
    console.error("updateUser failed", error.code, error.message);
    return { error: "generic" };
  }
  // Sign out every other device (and the check above); this one stays signed in
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true, at: Date.now() };
}
