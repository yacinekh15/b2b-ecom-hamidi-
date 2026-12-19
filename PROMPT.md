# Build: private B2B wholesale ordering site (Next.js + Supabase)

You are building a complete, production-ready web app from a finished design and a finished, tested database. Read this whole file before writing code. Work milestone by milestone (section 12), and after each milestone run the app, check the acceptance criteria, and tell me what is done before moving on. Ask me only when something here is truly ambiguous; otherwise make the sensible choice and note it.

This folder contains:

| Path | What it is |
|---|---|
| `supabase/migrations/0001…0008_*.sql` | The complete database: tables, Row Level Security, triggers, RPC functions. **Already written and tested.** Apply in order. Do not edit them; if a change is needed, add `0008_*.sql`. |
| `supabase/functions/admin-users/index.ts` | Edge Function for account management (create users, reset password, deactivate). Deploy as is (syntax-checked, not yet run against a live project — test it). |
| `supabase/functions/r2-sign/index.ts` | Edge Function that signs photo/logo uploads to **Cloudflare R2** and deletes files there, after checking permissions. Same status: syntax-checked, test it live. |
| `templates/modele_import_produits.csv` | CSV import template (`;` separator, UTF-8 with BOM, includes Arabic). |
| `design-reference/*.dc.html` | The approved screen designs (HTML with inline styles; `{{…}}` are template holes, the `<script>` at the bottom holds sample data). **Match layout, wording, sizes and colors.** They are references, not code to copy: rebuild them as React components. |

---

## 1. The product in one paragraph

A **private wholesale (B2B) shop** for a business in Algeria. Anyone can browse the catalog **without prices**. Only approved client accounts see **wholesale prices** and can order. There is **no public sign-up and no online payment**: the owner (super admin) or allowed workers create accounts and hand the username + temporary password to the client. Clients order many products quickly from a **quick-order list**, edit or cancel while an order is pending, reorder past orders, and download a **bon de commande (PDF)**. Workers process orders, manage products (including **CSV import**), and clients. The **super admin** controls what each role can do through editable **permissions**. Users are **30–50 years old**: the UI must be large, clear and simple. Languages: **French (default) and Arabic (RTL)**.

## 2. Stack

- **Next.js** (latest stable, App Router, TypeScript, Server Components + Server Actions where useful)
- **Tailwind CSS** + **shadcn/ui** (restyled to the design tokens in section 9)
- **Supabase (Free plan)**: Postgres, Auth, Realtime, Edge Functions. Use **`@supabase/ssr`** for cookie-based auth in Next.js.
- **next-intl** for FR/AR translations and `dir="rtl"` for Arabic
- **Papa Parse** (CSV parsing in the browser), **browser-image-compression** (resize photos before upload), **JSZip** (photo ZIPs), **@react-pdf/renderer** (bon de commande PDF), **zod** (form validation)
- **Cloudflare R2** for all photos and the logo (free tier: 10 GB storage, no egress fees). Supabase Storage is **not** used.
- Hosting: **Vercel** for the Next.js app, Supabase for data/auth, R2 for images
- Package manager: pnpm (or npm if pnpm isn't available)

## 3. Setup (do this first, and write it into README.md)

1. Create the Supabase project. In **Authentication → Sign In / Providers**, turn **off** "Allow new users to sign up".
2. Apply migrations `0001` → `0008` in order (`supabase db push` with the CLI, or paste into the SQL editor one by one).
3. **Cloudflare R2** (write these steps in the README for the owner, with screenshots-level detail):
   - Create a bucket `shop-images`. Give it a public URL: a **custom domain** (e.g. `images.<their-domain>`, recommended for production) or the `r2.dev` URL for testing only.
   - Add a **CORS** rule on the bucket: allow `PUT` and `GET` from the site's origins (`http://localhost:3000`, the Vercel URL, the final domain), allowed headers `Content-Type, Cache-Control`.
   - Create an **R2 API token** with Object Read & Write, limited to this bucket.
4. Set the Edge Function secrets and deploy both functions:
   `supabase secrets set USER_EMAIL_DOMAIN=users.<their-domain> R2_ACCOUNT_ID=… R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=… R2_BUCKET=shop-images`
   then `supabase functions deploy admin-users` and `supabase functions deploy r2-sign`.
5. `.env.local`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_USER_EMAIL_DOMAIN` (same value as the secret), `NEXT_PUBLIC_IMAGES_BASE_URL` (the R2 public URL, no trailing slash). **Never** put the service_role key or any R2 secret in the Next.js app or any `NEXT_PUBLIC_*` variable.
6. Create the first super admin once, by hand: in Supabase Auth → Users → Add user, email `admin@<USER_EMAIL_DOMAIN>` with a strong password, "auto-confirm" on. Then in SQL:
   ```sql
   insert into public.profiles (id, username, role, must_change_password)
   select id, 'admin', 'super_admin', false from auth.users where email = 'admin@<USER_EMAIL_DOMAIN>';
   ```
7. Generate TypeScript types: `supabase gen types typescript --project-id … > src/lib/database.types.ts`.

## 4. Roles and permissions (already enforced by the database)

Roles: `super_admin`, `worker`, `client`. The super admin always has every permission. Others get permissions from `role_permissions` (per role) and `user_permission_overrides` (per user, wins over role). The database checks them with `has_permission(key)` in RLS; the UI must also hide what the user can't do (call `my_permissions()` once per session and keep it in context).

| Key | Meaning | Default |
|---|---|---|
| `prices.view` | See wholesale prices | client ✔, worker ✔ |
| `orders.create` | Place orders | client ✔ |
| `orders.edit_own_pending` | Edit/cancel own pending orders | client ✔ |
| `orders.manage` | Manage all orders, order on behalf of a client | worker ✔ |
| `products.manage` | Products, photos, formats, prices, CSV import | worker ✔ |
| `users.view` | See client list | worker ✔ |
| `users.create_client` | Create/reset/deactivate client accounts | worker ✘ (grant per worker) |
| `prices.clients` | Client discounts and special prices | worker ✘ |
| `reports.view` | Dashboard | worker ✔ |
| `settings.manage` | Shop settings (minimum order, receipt info, logo) | worker ✘ |

Worker accounts and the Permissions / Settings screens are **super admin only**.

## 5. Database: what you need to know (read the SQL for details)

**Main tables**
- `profiles` (id = auth user id): `username`, `role`, `full_name`, `company_name`, `phone`, `address`, `preferred_lang` ('fr'|'ar'), `is_active`, `must_change_password`, `discount_percent`.
- `categories` (`name_fr`, `name_ar`, `parent_id`, `position`, `is_active`).
- `products`: `sku` (the "référence"), `name_fr/ar`, `description_fr/ar`, `base_unit_fr/ar` (name of one item, e.g. "bouteille"), `category_id`, `is_active`, `updated_by`, `search_text` (maintained by trigger). Ignore the legacy `unit` column.
- `product_images`: `product_id`, `storage_path` (R2 key of the large photo), `thumb_path` (R2 key of the thumbnail), `original_name` (unique per product, for resumable bulk uploads), `position` (0 = main photo). `products_without_photo_count()` gives the "Sans photo" counter.
- `product_packagings` = **sales formats**: `label_fr/ar` ("À l'unité", "Carton de 12"), `units_per_pack`, `position`, `is_active`, `in_stock`. A product with **one** format can only be bought in that format ("Vendu uniquement par …").
- `packaging_prices`: base wholesale price per format (no anon access).
- `client_prices`: special fixed price per client + format. `profiles.discount_percent`: % off for that client. **Effective price = special price > discount > base.**
- `orders`: `client_id`, `status` (`pending` → `confirmed` → `preparing` → `ready` → `delivered`, or `cancelled`), `note`, `total` (trigger-computed), `delivery_address`, `delivery_date`, `order_number` (generated, "CMD-000124").
- `order_items`: `packaging_id`, `qty`, plus trigger-filled `product_id`, `pack_label`, `units_per_pack`, `unit_price`, `line_total`.
- `order_history` (status log), `notifications`, `price_history`, `app_settings` (single row: `min_order_amount`, `company_name`, `company_address`, `company_phone`, `company_legal`, `receipt_footer`, `logo_path`).

**Images (Cloudflare R2)**: public read through `NEXT_PUBLIC_IMAGES_BASE_URL`. Keys: `products/{product_id}/{uuid}.webp` and `…_thumb.webp`, logo `branding/logo-{timestamp}.{ext}`. Uploads: call the `r2-sign` Edge Function (`sign_product_photos` needs `products.manage`, `sign_logo` needs `settings.manage`), then `PUT` each file to the returned URL with headers `Content-Type` and `Cache-Control: public, max-age=31536000, immutable`, then insert the `product_images` row (or save `app_settings.logo_path`). Deleting a photo: delete the row, then call `r2-sign` with `{action: "delete", keys}`. The Supabase Storage buckets created by 0001/0007 stay unused.

**RPC functions to use from the app** (`supabase.rpc(...)`):

| Function | Use |
|---|---|
| `my_permissions()` | List of permission keys for the current user |
| `my_prices()` → `packaging_id, price, base_price` | Prices to show a logged-in client (already includes discount/special price). Show `base_price` struck through when different ("Votre prix"). |
| `search_products(p_query, p_limit)` → `product_id, score` | Typo-tolerant FR/AR search; works for visitors too |
| `place_order(p_items, p_note, p_delivery_address, p_delivery_date, p_client)` → order id | Create an order in one step. `p_items` = `[{packaging_id, qty}]`. `p_client` only for staff ordering for a client. |
| `replace_order_items(p_order, p_items)` | Edit a pending order's lines in one step |
| `reorder_items(p_order)` → `packaging_id, qty, available, reason` | "Commander à nouveau" |
| `import_products(p_rows, p_dry_run, p_hide_missing_formats)` | CSV import (see 7.5) |
| `set_client_discount(p_client, p_percent)` | Client discount |
| `dashboard_stats()` | Dashboard numbers (JSON) |
| `password_changed()` | Call right after `auth.updateUser({ password })` on first login |

**Rules the database enforces — show their error messages to the user, in plain words:**
- Prices, totals, format names come only from the database. **Never compute or send a price from the browser** (you may show live subtotals from `my_prices()`, but the saved order is priced by the DB).
- Minimum order amount (clients only; staff may go below), checked at the end of the transaction. Error text starts with "Montant minimum de commande".
- Out-of-stock or inactive formats can't be ordered ("Rupture de stock : …").
- Clients can edit/cancel only `pending` orders; workers can change any order.
- Notifications are created by triggers: new order → all staff with `orders.manage`; status change by staff → client; cancellation by client → staff. Subscribe with **Supabase Realtime** to `notifications` filtered by `user_id` for the bell badge. `data` holds `number`, `status`, `by_client`; build the message text in the user's language from `kind` + `data`.

## 6. Auth flow

- **Login by username**, not email: build `${username.toLowerCase()}@${NEXT_PUBLIC_USER_EMAIL_DOMAIN}` and call `signInWithPassword`. Never show the email to users.
- After login, load the profile. If `is_active` is false → sign out with a clear message. If `must_change_password` → force `/premiere-connexion` (no other page reachable) → `updateUser({password})` → `rpc('password_changed')`.
- Redirect after login: clients → catalog; staff → `/admin/commandes` (or dashboard if allowed).
- Middleware: refresh the Supabase session (per `@supabase/ssr` docs) and protect `/commande`, `/mes-commandes`, `/admin/**`. Check role/permissions on the server for every admin page and server action, not only in the UI.
- No "forgot password" self-service: the login page says "Mot de passe oublié ? Appelez-nous au …" (phone from `app_settings`).
- Account actions (create, reset password, activate/deactivate, edit client details) go through the **`admin-users` Edge Function** (`supabase.functions.invoke('admin-users', { body })`). It returns the generated temporary password once: show it big, with "Copier" and "Envoyer par WhatsApp" (`https://wa.me/?text=` prefilled with username + password + site URL).

## 7. Screens (see `design-reference/`)

Routes are in French; Arabic uses the same routes with a locale switch (cookie + `preferred_lang` saved on the profile). Every client page has a header link "العربية / Français".

### 7.1 Client side
1. **Catalogue = Commande rapide** (`/`, design `Main.dc.html`; phone version `PhoneOrder.dc.html`)
   - A **list** (not cards): photo thumbnail, name, reference, sales-format buttons (`[À l'unité] [Carton de 12]`) or the yellow label "Vendu uniquement par …" when only one format, price for the selected format ("/ carton"), quantity stepper (− input +), subtotal, and "= 24 bouteilles" under it.
   - Typing directly in the quantity box; **Tab moves to the next product's quantity** (the −/+ buttons have `tabIndex={-1}`); focusing a box selects its content.
   - Rows with a quantity are highlighted (light blue + left bar).
   - Out-of-stock format: "· rupture" on the format button and a red "Rupture de stock" box instead of the stepper.
   - Special price: price + struck base price + "Votre prix".
   - **"Détails"** button per row expands an inline panel (one open at a time): large photo + thumbnails, description, reference, category, list of formats with contents and prices, "Voir la fiche complète".
   - Category chips + **"Déjà commandés"** (products this client ordered before), sort select, pagination (or "Afficher plus") — load 30–50 rows per page from the server.
   - **Sticky bottom bar**: "N produits choisis", total, "Tout remettre à 0", "Ajouter à ma commande →". Keep the in-progress quantities in localStorage so a refresh doesn't lose them.
   - Visitors (not logged in): same list, no prices, a "Se connecter pour voir le prix et commander" button per row, and a blue banner with the phone number.
2. **Search** (`Search.dc.html`): header search with suggestions dropdown (debounce ~250 ms, `search_products`), "Vous vouliez dire « … » ?" when the top result doesn't contain the query, "Voir tous les résultats dans la liste".
3. **Fiche produit** (`/produit/[id]`, `Product.dc.html`): gallery, name, reference, "1. Choisissez le format" (large radio cards showing contents and price per item), "2. Quantité", subtotal, "Ajouter à ma commande", info box (no online payment; editable while pending), description.
4. **Ma commande** (`/commande`, `Cart.dc.html`): lines with format, stepper, "Retirer"; summary with total, **minimum order check** ("Minimum de commande (… DA) atteint" or how much is missing, button disabled), delivery address (prefilled from profile), preferred delivery day, note, "Envoyer ma commande" → `place_order`.
5. **Mes commandes** (`/mes-commandes`, `Orders.dc.html` + Arabic `OrdersAr.dc.html`): success banner after sending, status filter tabs, cards with number, date, count, total, colored status pill + one plain sentence explaining it. Buttons: "Modifier" + "Annuler" (pending only), **"Commander à nouveau"** (fills the quick-order list via `reorder_items`, tells which items are unavailable), "Bon de commande (PDF)", "Voir le détail".
6. **Connexion** (`/connexion`, `Login.dc.html`): username, password with "Afficher", "Rester connecté", big button, phone help box, "Voir le catalogue sans me connecter".
7. **Première connexion** (`/premiere-connexion`, `ChangePassword.dc.html`): new password twice, live rule checklist (≥ 8 characters, a digit, both identical).

### 7.2 Admin side (`/admin/...`, dark top bar with notification bell, left menu; items the user can't access are hidden or greyed under "Super admin uniquement")
1. **Tableau de bord** (`AdminDashboard.dc.html`, `reports.view`): tiles (pending orders → link, orders this week, amount this week, active clients), top 5 products (30 days, bars), clients without an order for 30 days with a call button (`tel:`).
2. **Commandes** (`AdminOrders.dc.html`, `orders.manage`): tabs Nouvelles / En cours / Prêtes / Livrées / Toutes with counts, search, list + detail side by side. Detail: client + phone (`tel:`), delivery date/address, client note, lines, total, **one big button for the next step** (Confirmer la commande → Commencer la préparation → Marquer comme prête → Marquer comme livrée), "Modifier les produits" (`replace_order_items`), "Imprimer le bon (PDF)", "Annuler la commande" (pending/confirmed), history from `order_history`. "+ Commande par téléphone" = quick-order list in staff mode with a client picker (`place_order` with `p_client`). New orders appear live (Realtime) with the bell badge.
3. **Produits** list (search, category filter, visible/hidden, in-stock filter, **"Sans photo" filter**) and **Modifier un produit** (`AdminProduct.dc.html`, `products.manage`): 1. Informations (reference, category, unit name FR/AR, visible), 2. Nom et description FR | AR (Arabic fields `dir="rtl"`), 3. Photos (upload multiple, make the two sizes described in 7.6 before upload, drag to reorder, first = main, delete), 4. Formats de vente et prix (rows: name FR, name AR, contents, price, visible, **En stock / Rupture** switch, delete; "+ Ajouter un format"; per-item price hint "soit 115,00 DA la bouteille"), 5. Historique des prix (`price_history`, normal prices only). Sticky save bar with "Dernière modification par … le …". Also "Nouveau produit".
4. **Import CSV** (`AdminImport.dc.html`, `products.manage`): see 7.5.
5. **Clients et employés** (`AdminClients.dc.html`): tabs Clients / Employés (super admin). Table with name, username, phone, last order, discount, status, "Gérer". "+ Nouveau client" form → Edge Function → green card with username + temporary password (shown once), "Copier les identifiants", "Envoyer par WhatsApp". Manage panel: contact details, address, "Réinitialiser le mot de passe", "Désactiver / Réactiver le compte"; prices panel (`prices.clients`): discount %, special prices per format (normal price struck), add/remove.
6. **Permissions** (`AdminPermissions.dc.html`, super admin): table of permissions × Clients / Employés with switches (only meaningful cells; "—" elsewhere; "Toujours" for super admin), changes saved immediately to `role_permissions`; "Exceptions pour un employé": pick a worker, per permission choose Comme le rôle / Autorisé / Refusé (`user_permission_overrides`, delete the row for "Comme le rôle").
7. **Paramètres** (`AdminSettings.dc.html`, `settings.manage`): minimum order amount; **logo upload** (to R2 via `r2-sign` `sign_logo`, save `logo_path`, preview, remove); company name, phone, address, legal mentions (RC, NIF, NIS, AI), receipt footer; link to a sample receipt. The logo is also shown in the site header when set.

### 7.3 Bon de commande PDF (`Receipt.dc.html`, A4)
Generated on the server (route handler with @react-pdf/renderer), available to the client for their own orders and to staff. Content: **logo** (from `app_settings.logo_path`) + company name, address, phone, legal mentions | "BON DE COMMANDE", "N° CMD-…", date. Boxes: CLIENT (company, contact, phone, username) and LIVRAISON (date, address). Table: **Produit (+ réf.), Qté, Unités ("8 bidons"), Prix unitaire, Total (DA)**, TOTAL row. Line "Paiement à la livraison ou selon accord. Ce bon n'est pas une facture." Footer: receipt footer text + "CMD-… · page x/y". **No format column, no client remark, no signature boxes.** Embed a font that supports Arabic too (e.g. Noto Sans Arabic / IBM Plex Sans Arabic) in case names contain Arabic.

### 7.4 Notifications
Bell in headers (staff) and badge on "Mes commandes" (clients). Dropdown list, mark as read (`read_at`). Email/WhatsApp sending is **not** in scope now: leave a clear TODO and a placeholder Edge Function `notify` that a Database Webhook on `notifications` INSERT could call later.

### 7.5 CSV import
- Buttons: "Télécharger le modèle vide" (`templates/modele_import_produits.csv`, served from `public/`), "Télécharger le catalogue actuel" (generate the same columns from the DB, `;` separator, UTF-8 **with BOM** so Excel keeps Arabic).
- Columns: `reference; categorie; nom_fr; nom_ar; description_fr; description_ar; unite_fr; unite_ar; format_fr; format_ar; contient; prix; visible`. One line = one format; same reference = same product; product fields read from its first line; empty cell = keep current value.
- Parse with Papa Parse (auto-detect `;` or `,`, strip BOM, trim headers, lowercase them), add `line` = file line number to each row, call `import_products(rows, p_dry_run: true)` → show the result: counts (new / updated products, formats, new categories), **errors with line numbers** (red box, "Rien n'a été enregistré"), preview table. "Importer N produits" is disabled while there are errors; on click call with `p_dry_run: false`. Option checkbox "Masquer les formats absents du fichier" → `p_hide_missing_formats`. Max 5,000 lines.
- **Photos en lot**: see 7.6.

### 7.6 Bulk photos (the catalog will have ~5,000 products, so this must be robust)
Screen: section "Photos en lot" on the Import page (`AdminImport.dc.html`), `products.manage`.
- **Input**: drag-and-drop or pick **many image files at once, a whole folder, or a ZIP** (unzip in the browser with JSZip). Accept JPG, PNG, WebP, HEIC if the browser can decode it.
- **Matching by file name**: `REFERENCE.jpg` = main photo, `REFERENCE-2.jpg`, `REFERENCE-3.jpg` = extra photos (position 1, 2). Match `sku` case-insensitively, ignore spaces and the extension. Optional **mapping CSV** (`fichier;reference`) for photos whose names don't match (e.g. `IMG_4521.jpg;JV-01L`).
- **Before uploading, show a summary**: N photos matched to M products, list of **files with no matching product**, products that **already have photos** (choice: "Remplacer" / "Ajouter après les photos existantes" / "Ignorer ces produits"). Nothing is uploaded until the user confirms.
- **Two sizes per photo, made in the browser** (browser-image-compression or canvas): large **1200 px, WebP quality ~0.8** for the product page and Détails panel, and thumbnail **320 px, WebP ~0.75** for list rows, both uploaded to R2 with the URLs from `r2-sign` (one call per batch of up to 20 photos). The list must only ever load thumbnails. Save `storage_path`, `thumb_path` and `original_name` in `product_images`. Aim for ~100–150 KB large and ~15 KB thumbnail.
- **Upload engine**: queue with 4 uploads in parallel, retry each failed file up to 3 times, progress bar ("1 240 / 1 980 photos envoyées"), pause/resume, and the tab can be left open for a long run. **Resumable**: if the page is closed, re-dropping the same files skips photos already uploaded (`product_images` has a unique `product_id + original_name`; check before uploading).
- **Final report**: uploaded, skipped, failed (with retry button), unmatched files; downloadable as CSV.
- **Products list**: add a filter **"Sans photo"** and a counter ("312 produits sans photo") so the team can fill gaps progressively.
- **Placeholder**: products without a photo show a neutral grey picture icon (no broken images), on both client and admin screens.
- Build every image URL through **one helper** (`imageUrl(path, "thumb"|"large")`) and never hard-code the R2 URL elsewhere: it reads `NEXT_PUBLIC_IMAGES_BASE_URL` and returns a grey placeholder when the path is empty.
- Set `Cache-Control` to a long max-age on uploads (new files get new names, so caching is safe).
- Display images with plain `<img loading="lazy">` (or `next/image` with `unoptimized`): they are already resized, so don't spend Vercel image-optimization quota.
- Scale to plan for: **~5,000 products and ~50 clients**, about 10,000 images ≈ 1.3 GB in R2 (inside the free tier). The catalog must stay fast at this size: server-side pagination and search only, never load the whole catalog in the browser, lazy-load thumbnails.

## 8. Behaviour details that matter
- Money: format as `1 380,00 DA` (fr-DZ style: space thousands, comma decimals). Arabic pages: same numbers with Western digits, "دج".
- Never show a price to visitors or users without `prices.view`; don't even request it.
- All lists that can be long are paginated server-side.
- Every destructive action (cancel order, deactivate account, delete format/photo) asks for confirmation in a simple dialog with words, not icons.
- Errors from the database are shown in plain French/Arabic next to the action, never as raw JSON.
- Loading states on every button that calls the server (disable + "…").
- Phone-first responsive layout: everything works at 360px wide; quick-order bottom bar stays visible.
- Accessibility: real `<button>`/`<a>`/`<label>`, focus outline 3px `#F59E0B`, `aria-label` on icon buttons, contrast ≥ 4.5:1.

## 9. Design tokens (from the designs)
- Font: **Inter** (Latin), **IBM Plex Sans Arabic** (Arabic). Base size **18px** client side, 17px admin; line-height 1.5.
- Colors: background `#F4F5F7`, surface `#FFFFFF`, border `#D1D5DB`, input border `#9CA3AF`, text `#111827`, muted text `#4B5563`, **primary `#0B5CAD`** (hover `#084A8C`), primary tint `#EEF5FD` / `#E8F1FB`, counter badge `#C2410C`, admin top bar `#111827`.
- Status pills: pending `#FEF3C7`/`#92400E`, confirmed/preparing `#DBEAFE`/`#1E3A8A`, ready `#E0E7FF`/`#3730A3`, delivered `#DCFCE7`/`#166534`, cancelled `#E5E7EB`/`#374151`. Error `#FEF2F2`/`#991B1B`, warning `#FEF3C7`/`#92400E`.
- Sizes: buttons/inputs **48–60px** tall, radius 10–12px (cards 14px), touch targets ≥ 44px. Buttons always have text, not only icons. No emoji.

## 10. Security checklist
- service_role key and R2 secrets only inside Edge Functions. Browser and Next.js use the anon key + the user's session; RLS does the rest.
- Every server action re-checks the session and permission (`has_permission`) even if the UI hid the button.
- Do not bypass the RPCs for orders (`place_order`, `replace_order_items`), they bundle the minimum-order check.
- Rate-limit the login form (e.g. simple per-IP limit in middleware or Vercel firewall) and show a generic "Identifiant ou mot de passe incorrect".
- Inactive users: signed out on next request.

## 10b. Backups (the project runs on Supabase's Free plan)
- Add a **GitHub Actions** workflow that runs **every night**: `supabase db dump` (schema + data) with the database connection string stored as a GitHub secret, compresses it, and uploads it to a **separate, private** R2 bucket `shop-backups` (its own API token, never public). Keep the last 30 dumps (delete older ones in the same job).
- Photos in R2 don't need this (R2 is durable); the database holds the orders and clients.
- README: how to restore a dump into a new Supabase project, step by step.
- Note in the README: a Supabase Free project pauses after a week with no activity; with daily orders this won't happen, but if the shop closes for holidays someone should open the site once a week.

## 11. Testing
- Write a seed script (`supabase/seed.sql` or a TS script using the Edge Function) with: 1 super admin, 2 workers (one with `users.create_client` override), 3 clients (one with 5% discount and a special price), 3 categories, ~15 products (some with one format only, one format out of stock), photos optional, minimum order 5,000 DA.
- Playwright end-to-end tests for: visitor sees no prices; client login → first-login password → quick order with Tab → below-minimum blocked → order sent → appears for worker live → worker confirms → client sees status + notification → client can no longer edit → PDF downloads with logo; CSV dry run shows errors with line numbers, then a clean import; worker without `users.create_client` can't create a client; super admin toggles `prices.view` off for clients → prices disappear.

## 12. Milestones (stop and report after each)
1. Project setup, Supabase clients (server/browser/middleware), R2 setup + `r2-sign` deployed and tested with one upload, image URL helper, i18n FR/AR + RTL, design tokens, layout shells (client header, admin shell). README with setup steps.
2. Auth: username login, first-login password, inactive handling, route protection, permissions context.
3. Catalog quick-order list (visitor + client), formats, stock, special prices, details panel, search, product page, phone layout.
4. Cart, minimum order, delivery, `place_order`, Mes commandes (edit, cancel, reorder), bon de commande PDF with logo.
5. Admin: orders screen (status flow, edit, phone order, history, live updates), notifications bell.
6. Admin: products list + editor (photos, formats, stock, price history), CSV import + catalog export, **bulk photos (7.6), tested with at least 500 images**.
7. Admin: clients & employees (Edge Function), discounts & special prices, permissions screen, settings (logo), dashboard.
8. Seed data, Playwright tests, nightly backup workflow, accessibility and mobile pass, deploy to Vercel, final README.

Out of scope for now (leave TODOs): sending email/WhatsApp notifications, invoices (factures), online payment, delivery rounds.

---

## 13. Changes requested after launch

1. **Landing page** (done): `/` is a landing page for visitors (company, categories, the newest products in a grid with photos, no prices, how to order, contact). Signed-in users land on the quick-order catalogue; the full catalogue is also at `/catalogue`.
2. **Menu bar under the header** (done): "Accueil" (the landing page, `/accueil` for signed-in users), "Catalogue", "Mes commandes" (with the badge), "Mon compte", and a visible **"Déconnexion"** button. On phones it wraps onto two lines so every button stays visible.
3. **Mon compte** (`/mon-compte`, done): a signed-in user changes their name, phone, delivery address and site language (the only profile columns the database lets them change; username and company name stay with the staff), changes their password (the current one is checked first, other devices are signed out), and signs out.

### Status against this version of the brief
The app was first built from the previous version of this brief (Supabase Storage, migrations up to 0011), then moved to this one: images in **Cloudflare R2** through the `r2-sign` Edge Function (migration `0012_r2_images.sql`: `thumb_path`, `original_name`, `products_without_photo_count()`), every address through `imageUrl()`, two sizes per photo, the bulk-photo screen of 7.6 (folder/files/ZIP, mapping CSV, Ajouter/Remplacer/Ignorer, queue of 4 with 3 tries, pause/resume, resumable, report CSV, "Sans photo" filter and counter) and the nightly backup workflow of 10b (`.github/workflows/backup.yml`, `scripts/backup-db.sh`). Photos uploaded before the move stay in Supabase Storage and still display. Owner setup steps are in the README ("Cloudflare R2", "Backups").
