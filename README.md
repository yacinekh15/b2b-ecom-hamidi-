# Boutique de gros (B2B) — Next.js + Supabase

Private wholesale ordering site: public catalog without prices, approved
clients see their wholesale prices and order; staff process orders, manage
products and clients. French (default) and Arabic (RTL).

The full product brief is in [`PROMPT.md`](PROMPT.md). Approved screen
designs are in [`design-reference/`](design-reference).

## Stack

- Next.js 16 (App Router, TypeScript, Server Components + Server Actions)
- Tailwind CSS v4 with the design tokens in `src/app/globals.css`
- Supabase: Postgres + RLS, Auth, Storage, Realtime, Edge Functions (`@supabase/ssr` for cookie sessions)
- next-intl (FR/AR, `dir="rtl"`), zod, Papa Parse, browser-image-compression, @react-pdf/renderer
- Playwright for end-to-end tests

## Project layout

| Path                                          | What                                                                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/0001…0010_*.sql`         | Database (tables, RLS, triggers, RPCs). `0001`–`0007` came with the brief and are **never edited**; `0008`–`0011` were added here. Changes go in a new file (`0012_*.sql`). |
| `supabase/functions/admin-users/`             | Edge Function for account management (uses the service_role key, server side only)                                                                                          |
| `src/proxy.ts`                                | Next.js proxy (formerly "middleware"): refreshes the Supabase session, protects `/commande`, `/mes-commandes`, `/admin/**`, `/premiere-connexion`                           |
| `src/lib/supabase/`                           | Supabase clients: `client.ts` (browser), `server.ts` (server), `proxy.ts` (session refresh)                                                                                 |
| `src/lib/auth.ts`                             | Current user + permissions (`getViewer`, `requirePermission`, `checkPermission` for server actions)                                                                         |
| `src/lib/database.types.ts`                   | Generated DB types (see step 6)                                                                                                                                             |
| `messages/fr.json`, `messages/ar.json`        | Translations                                                                                                                                                                |
| `src/app/(shop)`                              | Client side: catalog, product, cart, my orders                                                                                                                              |
| `src/app/(auth)`                              | Login, first login                                                                                                                                                          |
| `src/app/admin`                               | Staff side                                                                                                                                                                  |
| `supabase/seed.sql`, `scripts/seed-users.mts` | Demo data (catalog; accounts through the Edge Function) — local / staging only                                                                                              |
| `tests/e2e/`                                  | Playwright end-to-end tests                                                                                                                                                 |

## Setup (production)

1. **Create the Supabase project.** In **Authentication → Sign In / Providers**, turn **off** "Allow new users to sign up".
2. **Apply the migrations** `0001` → `0011` in order:
   ```bash
   pnpm exec supabase link --project-ref YOUR_PROJECT_REF
   ```
   ```bash
   pnpm exec supabase db push
   ```
   (or paste each file into the SQL editor, one by one, in order).
3. **Edge Function secret and deploy** (`USER_EMAIL_DOMAIN` is a hidden domain used only to build login emails, e.g. `users.your-domain.dz`):
   ```bash
   pnpm exec supabase secrets set USER_EMAIL_DOMAIN=users.your-domain.dz
   ```
   ```bash
   pnpm exec supabase functions deploy admin-users
   ```
4. **Environment variables.** Copy `.env.example` to `.env.local` (and set the same three in Vercel):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon / publishable key)
   - `NEXT_PUBLIC_USER_EMAIL_DOMAIN` (same value as the secret in step 3)

   **Never** put the service_role key in the Next.js app or in any `NEXT_PUBLIC_*` variable.

5. **Create the first super admin**, once, by hand: Supabase → Authentication → Users → Add user, email `admin@<USER_EMAIL_DOMAIN>`, a strong password, "Auto confirm" on. Then in the SQL editor:
   ```sql
   insert into public.profiles (id, username, role, must_change_password)
   select id, 'admin', 'super_admin', false from auth.users where email = 'admin@<USER_EMAIL_DOMAIN>';
   ```
   Log in on the site with username `admin`.
6. **Regenerate TypeScript types** after any schema change:
   ```bash
   pnpm exec supabase gen types typescript --project-id YOUR_PROJECT_REF > src/lib/database.types.ts
   ```

### First install without the command line

Everything above can also be done in the browser:

1. **Database:** Supabase → **SQL Editor** → **New query**: paste the whole of [`supabase/setup/all-in-one.sql`](supabase/setup/all-in-one.sql) (all migrations, in one transaction; generated by `pnpm setup:sql`) → **Run**. Once, on an empty project.
2. **Edge Function:** Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**, name it `admin-users`, paste [`supabase/functions/admin-users/index.ts`](supabase/functions/admin-users/index.ts), **Deploy**. In the function's **Details**, turn **off** "Enforce JWT verification" (the function checks the user itself).
3. **Secret:** Edge Functions → **Secrets** → add `USER_EMAIL_DOMAIN`.
4. **Vercel:** the Vercel ↔ Supabase integration adds the URL and the key (`NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, both work); add `NEXT_PUBLIC_USER_EMAIL_DOMAIN` yourself. The integration also adds server-only keys (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `POSTGRES_*`): this app never reads them, delete them from the Vercel project to follow the rule that the secret key lives only in Supabase.

## Deploy to Vercel

Do the Supabase steps above first (migrations, Edge Function, first super admin).

1. Push this repository to GitHub, then on vercel.com: **Add New → Project → Import** the repository. Vercel detects Next.js and pnpm; keep the default build command (`pnpm build`) and output settings. In **Settings → Build and Deployment → Node.js Version**, choose 22.x (20.x or later works).
2. **Settings → Environment Variables**, for Production (and Preview if you use preview deployments):
   - `NEXT_PUBLIC_SUPABASE_URL` = Supabase → Project Settings → API → Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the **anon / publishable** key (never the service_role / secret key)
   - `NEXT_PUBLIC_USER_EMAIL_DOMAIN` = the same value as the Edge Function secret `USER_EMAIL_DOMAIN`
   - optional: `LOGIN_RATE_LIMIT_PER_IP` (default 10 attempts per 15 minutes)
3. **Settings → Functions → Function Region**: pick the region closest to your Supabase project (e.g. Frankfurt `fra1` for a Supabase project in `eu-central-1`); every page talks to the database, so this matters more than anything else for speed.
4. **Deploy.** Then add your domain in **Settings → Domains** and, in Supabase → Authentication → URL Configuration, set the **Site URL** to that address.
5. Recommended: **Firewall → Rules → Rate limit** on `POST` requests to `/connexion` (e.g. 20 per minute per IP). The app's own limiter runs per server instance; the firewall rule covers all of them.
6. **First steps on the live site** (as the super admin):
   1. Paramètres: company name, phone, address, legal mentions, logo, minimum order; open "Voir un exemple de bon de commande".
   2. Import the catalog (`/admin/import`, template `public/modele_import_produits.csv`), then the photos ("Photos en lot").
   3. Permissions: check the switches for Clients and Employés.
   4. Clients et employés: create the employees, then the clients; send each one their identifiers ("Envoyer par WhatsApp").
   5. Place one test order with a test client, follow it to "Livrée", print its bon de commande, then deactivate the test client.

Each push to the main branch redeploys. A database change is a new migration: apply it (`supabase db push`) **before** deploying the code that needs it.

## Local development

Needs Docker and Node 20+ with pnpm.

```bash
pnpm install
```

```bash
pnpm exec supabase start
```

This applies all migrations to a local database. `pnpm exec supabase status -o env` prints the local URL and keys; put `API_URL` and `ANON_KEY` into `.env.local` (see `.env.example`) with `NEXT_PUBLIC_USER_EMAIL_DOMAIN=users.boutique.local` (the local Edge Function gets the same value from `edge_runtime.secrets` in `supabase/config.jsonc`).

```bash
pnpm dev
```

Open http://localhost:3000. Create the first super admin as in step 5 (local Studio, or the Auth admin API with the local service key).

Demo catalog (3 categories, 15 products, special cases such as a single-format product and an out-of-stock carton). `supabase start` / `supabase db reset` load it automatically; it is for local use only, never run it on production:

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f supabase/seed.sql
```

Demo accounts (after creating the local super admin): 2 employees (`worker2` has the "Gérer les comptes clients" exception), 3 clients (`epicerie.amine` has a 5 % discount and a special price on "Eau minérale 1,5 L — Pack de 6"). Temporary passwords are printed once; the script can be run again safely.

```bash
SEED_ADMIN_PASSWORD='your-local-admin-password' pnpm seed:users
```

Regenerate local types:

```bash
pnpm exec supabase gen types typescript --local > src/lib/database.types.ts
```

## Tests

End-to-end tests (Playwright) run against the local Supabase and a dev server on port 3000 (started automatically if none is running):

```bash
pnpm exec playwright test --trace off
```

- `auth.spec.ts`: login, first-login password, inactive accounts, permissions, rate limit.
- `orders.spec.ts` (needs `supabase/seed.sql`): minimum order (screen and database), send / edit / reorder / cancel, editing refused once the staff confirmed, PDF download, no access to another client's order.
- `admin-orders.spec.ts` (needs `supabase/seed.sql`): a new order appears live for the staff (list and bell), every status step with the client's notice and badge, staff product edit and cancel, phone order with the client's own prices, search, no access without `orders.manage`.
- `products.spec.ts` (needs `supabase/seed.sql`): CSV check with errors and line numbers (nothing saved), clean import, catalogue export (BOM, `;`), list filters, product editor (create, price history, stock switch, duplicate reference refused, format used in orders cannot be deleted), photos (WebP, 1600 px, reorder, delete), bulk photos, no access without `products.manage`.
- `admin-users.spec.ts` (needs `supabase/seed.sql`): new client with one-time credentials that work, taken username, password reset / deactivate / reactivate behind confirmations, discount and special price reflected in the client's catalog, a worker without `users.create_client` cannot create (screen and Edge Function) until given an exception, turning `prices.view` off for clients removes every price, settings and logo (headers, wrong file type, removal), dashboard numbers, no dashboard without `reports.view`.
- `journey.spec.ts` (needs `supabase/seed.sql`): the whole story in one run — visitor without prices, client first login, quick order with Tab, below-minimum blocked, order sent, appears live for an employee who confirms it, the client sees the status and the notice and can no longer edit, PDF downloaded with the logo inside.
- `a11y.spec.ts`: axe-core WCAG 2.1 A/AA checks (contrast included) and no horizontal scrolling at 360 px on every visitor, client and staff screen, in French and Arabic; 3 px amber focus outline.
- `catalog.spec.ts` (needs `supabase/seed.sql`): visitors never receive prices, Tab between quantities, bottom bar and "Ajouter", out of stock, special prices, details panel, search, product page.

They log in as the super admin from setup step 5 (`E2E_ADMIN_USERNAME` / `E2E_ADMIN_PASSWORD`, default `admin` / `AdminTest2026!` for local only) and create their own accounts through the `admin-users` Edge Function. All tests come from one IP, so run the dev server with `LOGIN_RATE_LIMIT_PER_IP=1000` when you start it yourself.

## Configuration

| Variable                                                                                     | Where                | Purpose                                                                                |
| -------------------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_USER_EMAIL_DOMAIN` | Next.js              | See setup step 4                                                                       |
| `LOGIN_RATE_LIMIT_PER_IP`                                                                    | Next.js (optional)   | Login attempts per IP per 15 minutes (default 10). Each username is also limited to 6. |
| `USER_EMAIL_DOMAIN`                                                                          | Edge Function secret | See setup step 3                                                                       |

## Decisions and notes

- **Cache Components is off** (`cacheComponents: false` in `next.config.ts`). Nearly every page depends on the session or the language cookie (prices, permissions, `<html dir>`), so the classic dynamic rendering model is simpler and safer here.
- **`proxy.ts` instead of `middleware.ts`**: Next.js 16 renamed the convention. The proxy only refreshes the session and checks "logged in"; role, permission, inactive-account and first-login checks run on the server in every layout, page and server action (`src/lib/auth.ts`), never only in the UI.
- **Language** is not in the URL: the same French routes serve both languages; the choice is kept in the `NEXT_LOCALE` cookie and saved to `profiles.preferred_lang` for logged-in users.
- **UI components** (`src/components/ui`) follow shadcn/ui's API style but are written in the repo and styled to the design tokens.
- **Auth:** login is a server action (`src/app/(auth)/connexion/actions.ts`) so it can be rate-limited; every failure shows the same "Identifiant ou mot de passe incorrect". The limiter is in memory per server instance; for stronger protection add a Vercel Firewall rate-limit rule on `POST /connexion`. "Rester connecté" unchecked turns the auth cookies into browser-session cookies.
- **Inactive accounts:** the Edge Function bans them in Auth (refresh fails) and sets `is_active = false`; every page load re-reads the profile, so an open session is signed out on the next request with a clear message.
- **Catalog prices** are read with the `my_prices()` RPC, only when the viewer has `prices.view`; for anyone else the price query is not made at all, so no price ever reaches the browser. The cart and the quick-order draft keep only product/format ids and quantities in `localStorage` (per user); the prices shown there are display copies, and the order total is always recomputed by `place_order` in the database.
- **Orders** are created with `place_order` and edited with `replace_order_items` only (server actions in `src/app/actions/orders.ts`); the browser sends format ids and quantities, never prices. Database errors (minimum order, out of stock, order already confirmed…) are turned into plain sentences in `src/lib/orders.ts`.
- **"Modifier"** loads a pending order into "Ma commande" (edit mode): the client can change quantities, remove lines or add products from the catalog, then "Enregistrer les modifications". The client's own cart is set aside meanwhile and comes back afterwards.
- **Delivery day**: "Le plus tôt possible" or one of the next 10 days, Fridays excluded (`src/lib/delivery.ts`).
- **Bon de commande PDF** (`/bon-de-commande/[id]`, `src/lib/pdf`): rendered on the server with @react-pdf/renderer, in French, with Inter and IBM Plex Sans Arabic embedded (files in `src/lib/pdf/fonts`, SIL OFL). The logo must be PNG or JPEG to appear in the PDF. A client gets the PDF of their own orders only; staff with `orders.manage` get any order.
- **Admin orders** (`/admin/commandes`): tabs by step, search by number or client, one big button per next step (pending → confirmed → preparing → ready → delivered). Status changes are conditional updates (`… where status = <the status on screen>`), so two employees clicking at once cannot skip a step; the second one gets "Cette commande a changé entre-temps". Staff can change products of any order not yet delivered or cancelled (through `replace_order_items`, which recomputes the client's prices; the minimum order does not apply to staff), cancel pending or confirmed orders, and print the bon de commande.
- **Phone order** (`/admin/commandes/telephone`): pick a client, then the same quick-order list shows **that client's** prices. Those come from `client_prices_for(client)` (migration `0008_staff_client_prices.sql`, allowed only with `orders.manage`); the order is saved with `place_order(p_client => …)`, so the database recomputes every price.
- **Notifications**: the database triggers from `0005` write rows in `notifications`; the browser listens with Supabase Realtime (own rows only, via RLS) to update the bell, the "Commandes" badge and the open orders list without reloading. Clients see a "Nouvelles informations" box on "Mes commandes" and a badge on the link. `supabase/functions/notify` is a placeholder for sending email/WhatsApp later (wire it to a Database Webhook on `notifications`).
- **Products** (`/admin/produits`, `products.manage`): list with search, category, visible/hidden and out-of-stock filters (30 per page). The editor saves the product, its formats and their base prices in one transaction through `save_product()` (migration `0009_product_editor.sql`): plain French errors (reference already used, duplicate format…), refuses to delete a format that appears in orders ("uncheck Visible instead"), and refuses to overwrite a product someone else saved in between. Price changes are logged by the `price_history` trigger and shown in "Historique des prix".
- **Photos** are compressed in the browser (`browser-image-compression`, longest side 1600 px, WebP quality 0.8, JPEG on browsers that cannot write WebP, no Web Worker so nothing is loaded from a CDN), uploaded to `product-images/{product_id}/{uuid}.webp` with the user's session, then recorded by a server action. Photo changes (add, reorder, delete) are saved at once. Migration `0009` adds the Storage SELECT policies (`product-images` for `products.manage`, `branding` for `settings.manage`) that the Storage API needs to delete or replace a file.
- **CSV import** (`/admin/import`): Papa Parse in the browser (`;`, `,` or tab detected, BOM removed, headers trimmed and lower-cased, file line numbers kept), refuses files that are not UTF-8 (the Arabic would be lost), then `import_products(dry run)` shows counts, errors with line numbers (translated for the Arabic screen) and a preview; "Importer" calls it again for real. Template: `public/modele_import_produits.csv`. "Télécharger le catalogue actuel" (`/admin/import/catalogue`) exports every product in the same columns, UTF-8 with BOM, `;` separator. **Photos en lot**: files named `REF.jpg`, `REF-2.jpg`… are matched to products by reference (case ignored; a full name that is itself a reference wins), compressed and added; unknown names are listed.
- **Clients et employés** (`/admin/clients`): accounts are created, reset, deactivated and their contact details changed **only through the `admin-users` Edge Function** (the only place holding the service_role key). The server action forwards the user's own access token; the function re-checks the permission (`users.create_client` for clients, super admin for employees, nobody can deactivate themselves). The temporary password is shown once in a green card with "Copier les identifiants" and "Envoyer par WhatsApp" (`wa.me`, Algerian numbers turned into `213…`). The Employés tab is shown to the super admin only.
- **Client prices** (`prices.clients`): the discount goes through `set_client_discount` (0–100 %), special prices are rows of `client_prices` (one per format); the normal price is shown struck through, and the history of special prices comes from `price_history`. The catalog and `place_order` apply special price first, then the discount.
- **Permissions** (`/admin/permissions`, super admin): one switch per meaningful role × permission cell, saved at once to `role_permissions` ("—" where a permission makes no sense for the role, "Toujours" for the super admin). "Exceptions pour un employé" writes `user_permission_overrides` (Autorisé / Refusé), and "Comme le rôle" deletes the row. Changes apply on the users' next page load.
- **Paramètres** (`/admin/parametres`, `settings.manage`): minimum order, company details, legal mentions and receipt footer (one update of `app_settings`). The logo (PNG/JPEG, max 1 MB, shrunk in the browser if bigger) is uploaded to the public `branding` bucket with the user's session, then the server action checks the file's real type and size, records `logo_path` and deletes the previous file. It appears in the shop and admin headers and on the PDF. "Voir un exemple de bon de commande" (`/admin/parametres/exemple-bon`) renders the PDF with the current settings and sample lines.
- **Tableau de bord** (`/admin/tableau-de-bord`, `reports.view`): one call to `dashboard_stats()` (migration `0010_dashboard_stats.sql`): orders to confirm, orders and amount over the last 7 days, active clients, top 5 products over 30 days, and up to 10 active clients without an order for 30 days with an "Appeler" (`tel:`) button. Cancelled orders are excluded. Staff without `prices.view` get no amount at all: migration `0011_dashboard_prices.sql` makes the function return them as null.
- **"Les plus commandés"** sorts by the client's own past orders (most units first); "Déjà commandés" shows only products the client has ordered.
- **Search** uses the `search_products` RPC (accents and case ignored, typo-tolerant). When the best match is a near spelling, the suggestions say "Vous vouliez dire « … » ?".
- **Landing page**: visitors on `/` see a landing page (`src/components/shop/landing.tsx`): the company, categories, a grid of the newest products (photos first, never prices) and how to order. Signed-in users on `/`, and any `/?q=…`/`/?cat=…` link, get the quick-order catalogue; `/catalogue` shows it to everyone.
- **Menu bar and account page**: under the shop header, `src/components/shop/main-nav.tsx` shows Accueil (`/accueil` when signed in), Catalogue, Mes commandes, Mon compte and Déconnexion; it wraps on phones. `/mon-compte` lets a user change their name, phone, delivery address and language (the columns the database allows them to update) and their password (the current one is checked on a session-less client first; other devices are then signed out).
- **Instant feedback on clicks**: `src/app/(shop)/loading.tsx` and `src/app/admin/loading.tsx` show "Chargement…" with placeholder blocks the moment a link is clicked (Next.js also prefetches up to that point), and the admin search forms use `next/form` (in-app navigation instead of a full page reload). Buttons that run a server action show their own "…" pending state.
- **Phones and accessibility**: every screen works at 360 px wide (wide tables scroll inside a focusable region); real buttons, links and labels; 3 px amber focus outline; icon-only buttons have an `aria-label` that starts with the visible word; contrast ≥ 4.5:1. `a11y.spec.ts` keeps it that way.
- Money is formatted `1 380,00 DA` (Arabic: `1 380,00 دج`, Western digits); numbers are wrapped in an LTR-isolated span inside Arabic text.

## Out of scope for now (TODO)

Sending email/WhatsApp notifications, invoices (factures), online payment, delivery rounds.
