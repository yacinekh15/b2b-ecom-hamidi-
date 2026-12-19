import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { expect, type Page } from "@playwright/test";

// Load .env.local (Playwright does not do it by itself)
const envFile = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const IMAGES_BASE_URL = (process.env.NEXT_PUBLIC_IMAGES_BASE_URL ?? "").replace(/\/+$/, "");
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const DOMAIN = process.env.NEXT_PUBLIC_USER_EMAIL_DOMAIN!;
export const ADMIN_USER = process.env.E2E_ADMIN_USERNAME ?? "admin";
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "AdminTest2026!";

export async function tokenFor(username: string, password: string): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${username}@${DOMAIN}`, password }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`login ${username} failed: ${JSON.stringify(json)}`);
  return json.access_token as string;
}

/** Calls the admin-users Edge Function as the given user (default: super admin). */
export async function adminUsers(body: Record<string, unknown>, token?: string) {
  const t = token ?? (await tokenFor(ADMIN_USER, ADMIN_PASSWORD));
  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-users`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}`, apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, string | boolean> };
}

export function uniqueName(prefix: string) {
  return `${prefix}.${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}

/** Creates an account through the Edge Function; returns its temp password. */
export async function createAccount(role: "client" | "worker", extra: Record<string, unknown> = {}) {
  const username = uniqueName(`e2e${role[0]}`);
  const { json, status } = await adminUsers({ action: "create", role, username, ...extra });
  expect(status, JSON.stringify(json)).toBe(200);
  return { username, password: String(json.temp_password), id: String(json.user_id) };
}

export async function loginUI(page: Page, username: string, password: string, opts: { remember?: boolean } = {}) {
  await page.goto("/connexion");
  await page.getByLabel("Nom d'utilisateur").fill(username);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  if (opts.remember === false) await page.getByLabel("Rester connecté sur cet appareil").uncheck();
  await page.getByRole("button", { name: "Se connecter" }).click();
}

/** Logs in and completes the first-login password change. */
export async function loginAndSetPassword(page: Page, username: string, temp: string, newPassword = "Nouveau2026") {
  await loginUI(page, username, temp);
  await expect(page).toHaveURL(/\/premiere-connexion/);
  await page.getByLabel("Nouveau mot de passe").fill(newPassword);
  await page.getByLabel("Retapez le mot de passe").fill(newPassword);
  await page.getByRole("button", { name: "Enregistrer et continuer" }).click();
  await expect(page).not.toHaveURL(/premiere-connexion/);
  return newPassword;
}

/** PostgREST call as the super admin (RLS applies as for any staff user). */
export async function supabaseRest(
  table: string,
  opts: { method?: string; body?: unknown; prefer?: string; query?: string } = {},
) {
  const t = await tokenFor(ADMIN_USER, ADMIN_PASSWORD);
  return fetch(`${SUPABASE_URL}/rest/v1/${table}${opts.query ?? ""}`, {
    method: opts.method ?? "GET",
    headers: {
      Authorization: `Bearer ${t}`,
      apikey: ANON,
      "Content-Type": "application/json",
      ...(opts.prefer ? { Prefer: opts.prefer } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

/** A small solid-colour PNG (valid file, for photo uploads). */
export function makePng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3)]);
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
