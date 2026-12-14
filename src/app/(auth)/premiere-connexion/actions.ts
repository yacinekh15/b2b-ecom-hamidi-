"use server";

import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";
import { passwordChecks } from "./rules";

export type FirstLoginState = { error?: "rules" | "same" | "weak" | "session" | "generic" };

export async function changeFirstPassword(_prev: FirstLoginState, formData: FormData): Promise<FirstLoginState> {
  const p1 = String(formData.get("password") ?? "");
  const p2 = String(formData.get("password2") ?? "");
  const next = safeNext(formData.get("next"));

  const c = passwordChecks(p1, p2);
  if (!c.length || !c.digit || !c.same || p1.length > 72) return { error: "rules" };

  const viewer = await getViewer();
  if (!viewer || !viewer.isActive) return { error: "session" };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: p1 });
  if (error) {
    if (error.code === "same_password") return { error: "same" };
    if (error.code === "weak_password") return { error: "weak" };
    if (error.status === 401 || error.code === "session_not_found") return { error: "session" };
    console.error("updateUser failed", error.code, error.message);
    return { error: "generic" };
  }
  const { error: rpcErr } = await supabase.rpc("password_changed");
  if (rpcErr) {
    console.error("password_changed failed", rpcErr.message);
    return { error: "generic" };
  }
  redirect(next ?? (viewer.isStaff ? "/admin" : "/"));
}
