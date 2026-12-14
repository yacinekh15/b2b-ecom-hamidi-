"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LOCALE_COOKIE } from "@/i18n/config";
import { usernameToEmail } from "@/lib/env";
import { clearRateLimit, rateLimit } from "@/lib/rate-limit";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { REMEMBER_COOKIE } from "@/lib/supabase/remember";

export type LoginState = {
  error?: "invalid" | "inactive" | "rate" | "required";
  retryInMin?: number;
  username?: string;
};

const schema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(64),
  password: z.string().min(1).max(200),
});

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const raw = {
    username: String(formData.get("username") ?? ""),
    password: String(formData.get("password") ?? ""),
  };
  const remember = formData.get("remember") === "on";
  const next = safeNext(formData.get("next"));

  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { error: "required", username: raw.username };
  const { username, password } = parsed.data;

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  // 10 attempts / 15 min per IP (LOGIN_RATE_LIMIT_PER_IP to change it),
  // 6 per username (slows password guessing)
  const perIp = Number(process.env.LOGIN_RATE_LIMIT_PER_IP) || 10;
  const byIp = rateLimit(`ip:${ip}`, perIp, 15 * 60_000);
  const byUser = rateLimit(`user:${username}`, 6, 15 * 60_000);
  if (!byIp.ok || !byUser.ok) {
    const sec = Math.max(byIp.ok ? 0 : byIp.retryInSec, byUser.ok ? 0 : byUser.retryInSec);
    return { error: "rate", retryInMin: Math.max(1, Math.ceil(sec / 60)), username };
  }

  // Remember-me flag must exist before the auth cookies are written
  const jar = await cookies();
  if (remember) jar.delete(REMEMBER_COOKIE);
  else jar.set(REMEMBER_COOKIE, "0", { path: "/", sameSite: "lax", httpOnly: false });

  const supabase = await createClient({ remember });
  // Only valid usernames can exist (same rule as the DB check)
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return { error: "invalid", username };

  const { data, error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(username),
    password,
  });
  if (error || !data.user) {
    // Deactivated accounts are banned in Auth by the admin-users function
    if (error?.code === "user_banned") return { error: "inactive", username };
    return { error: "invalid", username };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active, must_change_password, preferred_lang")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile) {
    await supabase.auth.signOut();
    return { error: "invalid", username };
  }
  if (!profile.is_active) {
    await supabase.auth.signOut();
    return { error: "inactive", username };
  }

  clearRateLimit(`user:${username}`);
  jar.set(LOCALE_COOKIE, profile.preferred_lang === "ar" ? "ar" : "fr", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  if (profile.must_change_password) {
    redirect("/premiere-connexion" + (next ? `?suivant=${encodeURIComponent(next)}` : ""));
  }
  redirect(next ?? (profile.role === "client" ? "/" : "/admin"));
}
