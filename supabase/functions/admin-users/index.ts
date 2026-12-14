// =====================================================================
//  Edge Function: admin-users
//  Account management that needs the secret service_role key, so it
//  runs on Supabase's servers and never in the browser.
//
//  Actions (POST JSON):
//    { action: "create", username, role: "client"|"worker", full_name?, company_name?, phone?, address? }
//    { action: "reset_password", user_id }
//    { action: "set_active", user_id, active: true|false }
//    { action: "update_profile", user_id, full_name?, company_name?, phone?, address? }
//
//  Rules:
//    - clients: users with permission "users.create_client" (super admin always)
//    - workers: super admin only
//    - nobody can deactivate themselves
//
//  Secrets to set:  supabase secrets set USER_EMAIL_DOMAIN=users.your-domain.com
//  (SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.)
//  Login in the app: signInWithPassword({ email: `${username}@${USER_EMAIL_DOMAIN}`, password })
// =====================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const fail = (message: string, status = 400) => json({ ok: false, error: message }, status);

// Easy to read and dictate on the phone: no 0/O, 1/l/I
function tempPassword(length = 10): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const clean = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Méthode non autorisée", 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const domain = Deno.env.get("USER_EMAIL_DOMAIN");
  if (!domain) return fail("USER_EMAIL_DOMAIN n'est pas configuré", 500);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return fail("Non connecté", 401);

  // Client acting AS the caller: permission checks use the caller's rights
  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  // Client with full rights: only used after the checks below
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const { data: userData, error: userErr } = await asCaller.auth.getUser();
  if (userErr || !userData?.user) return fail("Session invalide", 401);
  const callerId = userData.user.id;

  const can = async (key: string) => {
    const { data } = await asCaller.rpc("has_permission", { p_key: key });
    return data === true;
  };
  const { data: isSuper } = await asCaller.rpc("is_super_admin");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Requête invalide");
  }

  // Who may manage a given target account?
  const mayManage = async (targetId: string) => {
    const { data: target } = await admin.from("profiles").select("id, role").eq("id", targetId).maybeSingle();
    if (!target) return { ok: false as const, error: "Compte introuvable" };
    if (target.role === "client") {
      return (await can("users.create_client"))
        ? { ok: true as const, target }
        : { ok: false as const, error: "Permission refusée" };
    }
    return isSuper ? { ok: true as const, target } : { ok: false as const, error: "Réservé au super admin" };
  };

  switch (body.action) {
    case "create": {
      const username = String(body.username ?? "").trim().toLowerCase();
      const role = body.role === "worker" ? "worker" : "client";
      if (!USERNAME_RE.test(username)) {
        return fail("Nom d'utilisateur : 3 à 32 caractères, lettres minuscules, chiffres, . _ -");
      }
      if (role === "worker" && !isSuper) return fail("Seul le super admin peut créer des employés", 403);
      if (role === "client" && !(await can("users.create_client"))) return fail("Permission refusée", 403);

      const { data: exists } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
      if (exists) return fail("Ce nom d'utilisateur existe déjà");

      const password = tempPassword();
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: `${username}@${domain}`,
        password,
        email_confirm: true,
        user_metadata: { username },
      });
      if (createErr || !created.user) return fail("Création impossible : " + (createErr?.message ?? ""));

      const { error: profileErr } = await admin.from("profiles").insert({
        id: created.user.id,
        username,
        role,
        full_name: clean(body.full_name),
        company_name: clean(body.company_name),
        phone: clean(body.phone),
        address: clean(body.address),
        created_by: callerId,
        must_change_password: true,
      });
      if (profileErr) {
        await admin.auth.admin.deleteUser(created.user.id); // undo, nothing half-created
        return fail("Création impossible : " + profileErr.message);
      }
      return json({ ok: true, user_id: created.user.id, username, temp_password: password });
    }

    case "reset_password": {
      const id = String(body.user_id ?? "");
      const check = await mayManage(id);
      if (!check.ok) return fail(check.error, 403);
      const password = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      if (error) return fail(error.message);
      await admin.from("profiles").update({ must_change_password: true }).eq("id", id);
      return json({ ok: true, temp_password: password });
    }

    case "set_active": {
      const id = String(body.user_id ?? "");
      const active = body.active === true;
      if (id === callerId) return fail("Vous ne pouvez pas désactiver votre propre compte");
      const check = await mayManage(id);
      if (!check.ok) return fail(check.error, 403);
      // Ban in Auth too, so an open session cannot be refreshed
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
      if (error) return fail(error.message);
      await admin.from("profiles").update({ is_active: active }).eq("id", id);
      return json({ ok: true });
    }

    case "update_profile": {
      const id = String(body.user_id ?? "");
      const check = await mayManage(id);
      if (!check.ok) return fail(check.error, 403);
      const patch: Record<string, string | null> = {};
      for (const k of ["full_name", "company_name", "phone", "address"]) {
        if (k in body) patch[k] = clean(body[k]);
      }
      const { error } = await admin.from("profiles").update(patch).eq("id", id);
      if (error) return fail(error.message);
      return json({ ok: true });
    }

    default:
      return fail("Action inconnue");
  }
});
