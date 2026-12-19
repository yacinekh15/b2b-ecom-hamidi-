// =====================================================================
//  Edge Function: r2-sign
//  Photos and the shop logo live on Cloudflare R2. The R2 secret key
//  stays here, on Supabase's servers: the browser asks this function
//  for short-lived upload links (presigned PUT URLs), then sends the
//  files straight to R2.
//
//  Actions (POST JSON, with the user's session):
//    { action: "sign_product_photos", product_id, files: [{ name, ext? }] }   products.manage
//        up to 20 files; ext "webp" (default) or "jpg". For each file:
//        { name, key, thumb_key, url, thumb_url } — key = products/{id}/{uuid}.webp,
//        thumb_key = products/{id}/{uuid}_thumb.webp. Links work 15 minutes.
//    { action: "sign_logo", ext: "png" | "jpg" }                               settings.manage
//        { key: "branding/logo-<timestamp>-<random>.png", url }
//    { action: "delete", keys: [...] }                                         up to 100 keys
//        products/… needs products.manage, branding/… needs settings.manage.
//        A file still used by a product_images row or by the logo is refused,
//        so delete the row first, then the file.
//
//  Upload with:  PUT url, headers Content-Type and
//                Cache-Control: public, max-age=31536000, immutable
//
//  Secrets:  supabase secrets set R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… R2_BUCKET=shop-images
//  Local development only: R2_ENDPOINT (S3 endpoint the browser can reach) and
//  R2_INTERNAL_ENDPOINT (the same service as seen from this function).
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

const EXPIRES_SECONDS = 15 * 60;

// ---- AWS Signature V4 query signing (R2 speaks the S3 protocol) ------------
// Written out here so the function has no dependency to download.
const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
async function hmac(key: ArrayBuffer | Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(msg));
}
/** RFC 3986 encoding, as S3 expects. */
const rfc3986 = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** A presigned URL: anyone holding it may do `method` on this one object until it expires. */
async function presignUrl(opts: {
  method: "PUT" | "DELETE" | "GET";
  base: string;
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
  expires: number;
}) {
  const base = new URL(opts.base);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/auto/s3/aws4_request`;
  const path = `/${opts.bucket}/${opts.key.split("/").map(rfc3986).join("/")}`;
  const params: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${opts.accessKeyId}/${scope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(opts.expires)],
    ["X-Amz-SignedHeaders", "host"],
  ];
  const query = params
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`)
    .join("&");
  const canonical = [opts.method, path, query, `host:${base.host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256(canonical)].join("\n");
  let key: ArrayBuffer = await hmac(enc.encode(`AWS4${opts.secretAccessKey}`), day);
  for (const part of ["auto", "s3", "aws4_request"]) key = await hmac(key, part);
  const signature = hex(await hmac(key, toSign));
  return `${base.origin}${path}?${query}&X-Amz-Signature=${signature}`;
}
const PRODUCT_KEY = /^products\/(\d{1,12})\/[0-9a-f-]{36}(_thumb)?\.(webp|jpg)$/;
const LOGO_KEY = /^branding\/logo-\d{10,16}-[a-z0-9]{4,12}\.(png|jpg)$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Méthode non autorisée", 405);

  const accountId = Deno.env.get("R2_ACCOUNT_ID");
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
  const bucket = Deno.env.get("R2_BUCKET") ?? "shop-images";
  const endpoint = (Deno.env.get("R2_ENDPOINT") ?? `https://${accountId}.r2.cloudflarestorage.com`).replace(/\/$/, "");
  const internal = (Deno.env.get("R2_INTERNAL_ENDPOINT") ?? endpoint).replace(/\/$/, "");
  if (!accessKeyId || !secretAccessKey || (!accountId && !Deno.env.get("R2_ENDPOINT"))) {
    return fail("Le stockage des photos (R2) n'est pas configuré", 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return fail("Non connecté", 401);
  const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await asCaller.auth.getUser();
  if (userErr || !userData?.user) return fail("Session invalide", 401);

  const can = async (key: string) => {
    const { data } = await asCaller.rpc("has_permission", { p_key: key });
    return data === true;
  };

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("Requête invalide");
  }

  const sign = (method: "PUT" | "DELETE", base: string, key: string) =>
    presignUrl({ method, base, bucket, key, accessKeyId, secretAccessKey, expires: EXPIRES_SECONDS });
  const presign = (key: string) => sign("PUT", endpoint, key);

  switch (body.action) {
    case "sign_product_photos": {
      if (!(await can("products.manage"))) return fail("Action non autorisée", 403);
      const productId = Number(body.product_id);
      const files = Array.isArray(body.files) ? body.files : [];
      if (!Number.isInteger(productId) || productId <= 0) return fail("Produit invalide");
      if (files.length === 0 || files.length > 20) return fail("Entre 1 et 20 photos par demande");
      // The product must exist (RLS: products.manage sees every product)
      const { data: product } = await asCaller.from("products").select("id").eq("id", productId).maybeSingle();
      if (!product) return fail("Produit introuvable", 404);

      const out = [];
      for (const f of files as Record<string, unknown>[]) {
        const name = typeof f?.name === "string" ? f.name.slice(0, 200) : "";
        const ext = f?.ext === "jpg" ? "jpg" : "webp";
        const id = crypto.randomUUID();
        const key = `products/${productId}/${id}.${ext}`;
        const thumbKey = `products/${productId}/${id}_thumb.${ext}`;
        out.push({ name, key, thumb_key: thumbKey, url: await presign(key), thumb_url: await presign(thumbKey) });
      }
      return json({ ok: true, files: out, expires_in: EXPIRES_SECONDS });
    }

    case "sign_logo": {
      if (!(await can("settings.manage"))) return fail("Action non autorisée", 403);
      const ext = body.ext === "jpg" ? "jpg" : body.ext === "png" ? "png" : null;
      if (!ext) return fail("Format de logo invalide (PNG ou JPEG)");
      const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join("");
      const key = `branding/logo-${Date.now()}-${rand}.${ext}`;
      return json({ ok: true, key, url: await presign(key), expires_in: EXPIRES_SECONDS });
    }

    case "delete": {
      const keys = Array.isArray(body.keys) ? [...new Set(body.keys.filter((k) => typeof k === "string"))] : [];
      if (keys.length === 0 || keys.length > 100) return fail("Entre 1 et 100 fichiers par demande");
      const productKeys = keys.filter((k) => PRODUCT_KEY.test(k));
      const logoKeys = keys.filter((k) => LOGO_KEY.test(k));
      if (productKeys.length + logoKeys.length !== keys.length) return fail("Nom de fichier invalide");
      if (productKeys.length && !(await can("products.manage"))) return fail("Action non autorisée", 403);
      if (logoKeys.length && !(await can("settings.manage"))) return fail("Action non autorisée", 403);

      // Never remove a file that is still shown somewhere
      if (productKeys.length) {
        const list = productKeys.map((k) => `"${k}"`).join(",");
        const { data: used, error } = await asCaller
          .from("product_images")
          .select("id")
          .or(`storage_path.in.(${list}),thumb_path.in.(${list})`)
          .limit(1);
        if (error) return fail("Vérification impossible", 500);
        if (used?.length) return fail("Cette photo est encore utilisée par un produit", 409);
      }
      if (logoKeys.length) {
        const { data: s } = await asCaller.from("app_settings").select("logo_path").maybeSingle();
        if (s?.logo_path && logoKeys.includes(s.logo_path)) return fail("Ce logo est encore utilisé", 409);
      }

      const results = await Promise.all(
        keys.map(async (k) => {
          const res = await fetch(await sign("DELETE", internal, k), { method: "DELETE" });
          return res.ok || res.status === 404;
        }),
      );
      const failed = keys.filter((_, i) => !results[i]);
      return json({ ok: failed.length === 0, deleted: keys.length - failed.length, failed });
    }

    default:
      return fail("Action inconnue");
  }
});
