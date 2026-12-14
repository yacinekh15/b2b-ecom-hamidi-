/**
 * Demo accounts, created through the admin-users Edge Function (never with
 * the service_role key). Run after supabase/seed.sql and after the super
 * admin exists (README, setup step 5):
 *
 *   SEED_ADMIN_PASSWORD='…' node scripts/seed-users.mts
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
 * NEXT_PUBLIC_USER_EMAIL_DOMAIN from .env.local. Accounts that already exist
 * are kept as they are (their password is not changed). For demo / staging
 * only: do not run it on the real shop.
 *
 * Creates:
 *   worker1              employee (role defaults)
 *   worker2              employee + exception "users.create_client" allowed
 *   epicerie.amine       client, 5 % discount, special price 195 DA on EM-15L "Pack de 6"
 *   superette.nour       client
 *   boulangerie.yasmine  client
 */
import fs from "node:fs";
import path from "node:path";

const envFile = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].trim();
  }
}

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const DOMAIN = process.env.NEXT_PUBLIC_USER_EMAIL_DOMAIN;
const ADMIN = process.env.SEED_ADMIN_USERNAME ?? "admin";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;

if (!URL_ || !ANON || !DOMAIN || !ADMIN_PASSWORD) {
  console.error(
    "Missing settings: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_USER_EMAIL_DOMAIN (.env.local) and SEED_ADMIN_PASSWORD.",
  );
  process.exit(1);
}

type Account = {
  username: string;
  role: "client" | "worker";
  full_name?: string;
  company_name?: string;
  phone?: string;
  address?: string;
};

const ACCOUNTS: Account[] = [
  { username: "worker1", role: "worker", full_name: "Sofiane Benali", phone: "0661 10 20 30" },
  { username: "worker2", role: "worker", full_name: "Nadia Khelifi", phone: "0661 40 50 60" },
  {
    username: "epicerie.amine",
    role: "client",
    company_name: "Épicerie Amine",
    full_name: "Amine Haddad",
    phone: "0550 11 22 33",
    address: "12 rue des Frères Bouadou, Bir Mourad Raïs, Alger",
  },
  {
    username: "superette.nour",
    role: "client",
    company_name: "Supérette Nour",
    full_name: "Yacine Mansouri",
    phone: "0770 44 55 66",
    address: "Cité 500 logements, bloc C, Blida",
  },
  {
    username: "boulangerie.yasmine",
    role: "client",
    company_name: "Boulangerie Yasmine",
    full_name: "Yasmine Belkacem",
    phone: "0560 77 88 99",
    address: "Avenue de l'ALN, Boufarik",
  },
];

async function login(): Promise<string> {
  const res = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON!, "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${ADMIN}@${DOMAIN}`, password: ADMIN_PASSWORD }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Login as "${ADMIN}" failed: ${json.error_description ?? json.msg ?? res.status}`);
  return json.access_token;
}

async function main() {
  const token = await login();
  const headers = { Authorization: `Bearer ${token}`, apikey: ANON!, "Content-Type": "application/json" };

  async function rest(pathAndQuery: string, init: RequestInit = {}) {
    const res = await fetch(`${URL_}/rest/v1/${pathAndQuery}`, { ...init, headers: { ...headers, ...init.headers } });
    const text = await res.text();
    if (!res.ok) throw new Error(`${pathAndQuery}: ${res.status} ${text}`);
    return text ? JSON.parse(text) : null;
  }

  const ids: Record<string, string> = {};
  const created: { username: string; password: string }[] = [];

  for (const a of ACCOUNTS) {
    const existing = await rest(`profiles?select=id&username=eq.${encodeURIComponent(a.username)}`);
    if (existing.length) {
      ids[a.username] = existing[0].id;
      console.log(`= ${a.username} already exists, kept`);
      continue;
    }
    const res = await fetch(`${URL_}/functions/v1/admin-users`, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "create", ...a }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(`create ${a.username}: ${res.status} ${JSON.stringify(json)}`);
    ids[a.username] = json.user_id;
    created.push({ username: a.username, password: json.temp_password });
    console.log(`+ ${a.username} created`);
  }

  // worker2 may create client accounts (exception to the Employé role)
  await rest("user_permission_overrides?on_conflict=user_id,permission_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ user_id: ids["worker2"], permission_key: "users.create_client", allowed: true }),
  });
  console.log("✓ worker2: exception « Gérer les comptes clients » = Autorisé");

  // epicerie.amine: 5 % discount and a special price on "Eau minérale 1,5 L — Pack de 6"
  await rest("rpc/set_client_discount", {
    method: "POST",
    body: JSON.stringify({ p_client: ids["epicerie.amine"], p_percent: 5 }),
  });
  const [fmt] = await rest(
    `product_packagings?select=id,products!inner(sku)&products.sku=eq.EM-15L&label_fr=eq.${encodeURIComponent("Pack de 6")}`,
  );
  if (!fmt) throw new Error("EM-15L « Pack de 6 » not found: load supabase/seed.sql first.");
  await rest("client_prices?on_conflict=client_id,packaging_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ client_id: ids["epicerie.amine"], packaging_id: fmt.id, price: 195 }),
  });
  console.log("✓ epicerie.amine: remise 5 %, prix spécial 195 DA sur EM-15L Pack de 6");

  if (created.length) {
    console.log("\nTemporary passwords (shown once; each user chooses their own at first login):");
    for (const c of created) console.log(`  ${c.username.padEnd(22)} ${c.password}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
