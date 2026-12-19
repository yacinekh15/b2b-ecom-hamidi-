import { expect, test, type Page } from "@playwright/test";
import { createAccount, IMAGES_BASE_URL, loginAndSetPassword, makePng, supabaseRest } from "./helpers";

// Seed (supabase/seed.sql): JV-01L "Javel 1 L", its "Carton de 12" is out of stock.

const HEADER =
  "reference;categorie;nom_fr;nom_ar;description_fr;description_ar;unite_fr;unite_ar;format_fr;format_ar;contient;prix;visible";
const csv = (lines: string[]) => Buffer.from("\uFEFF" + [HEADER, ...lines].join("\r\n"), "utf8");

async function product(sku: string) {
  const res = await supabaseRest("products", {
    query: `?select=id,sku,name_fr,is_active,product_images(storage_path,thumb_path,original_name,position),product_packagings(id,label_fr,in_stock,is_active,packaging_prices(wholesale_price))&sku=eq.${encodeURIComponent(sku)}`,
  });
  const rows = (await res.json()) as {
    id: number;
    name_fr: string;
    is_active: boolean;
    product_images: {
      storage_path: string;
      thumb_path: string | null;
      original_name: string | null;
      position: number;
    }[];
    product_packagings: {
      id: number;
      label_fr: string;
      in_stock: boolean;
      is_active: boolean;
      packaging_prices: { wholesale_price: number } | null;
    }[];
  }[];
  return rows[0] ?? null;
}

const publicUrl = (path: string) => `${IMAGES_BASE_URL}/${path}`;

test.describe("Produits — employé", () => {
  test.describe.configure({ mode: "serial" });
  let page: Page;
  const stamp = Date.now().toString(36).toUpperCase();
  const skuA = `E2E-${stamp}-A`;
  const skuB = `E2E-${stamp}-B`;
  const skuNew = `E2E-${stamp}-N`;

  test.beforeAll(async ({ browser }) => {
    const w = await createAccount("worker");
    page = await (await browser.newContext()).newPage();
    await loginAndSetPassword(page, w.username, w.password);
  });
  test.afterAll(async () => {
    await page.context().close();
  });

  test("CSV: the check lists errors with their line numbers and saves nothing; a clean file is imported", async () => {
    await page.goto("/admin/import");
    await expect(page.getByRole("heading", { name: "Importer des produits (CSV)" })).toBeVisible();

    // Line 3: bad price. Line 4: new product without its Arabic name.
    await page.getByLabel("Fichier CSV à importer").setInputFiles({
      name: "catalogue.csv",
      mimeType: "text/csv",
      buffer: csv([
        `${skuA};Test E2E;Produit A;منتج أ;;;bouteille;قارورة;À l'unité;بالوحدة;1;150;oui`,
        `${skuA};;;;;;;;Carton de 6;كرتونة من 6;6;1.380,00;oui`,
        `${skuB};;Produit B;;;;;;Pack de 4;;4;400;oui`,
      ]),
    });
    await expect(page.getByText(/3\slignes · séparateur «\s;\s» détecté/)).toBeVisible();
    const errors = page.getByTestId("import-errors");
    await expect(errors).toContainText(/2\serreurs à corriger\.\sRien n'a été enregistré\./);
    await expect(errors.getByRole("listitem").filter({ hasText: "Ligne 3" })).toContainText(
      /Prix invalide \(ex\.\s:\s1380 ou 1380,50\)\. Valeur lue\s:\s«\s1\.380,00\s»/,
    );
    await expect(errors.getByRole("listitem").filter({ hasText: "Ligne 4" })).toContainText(`Nouveau produit ${skuB}`);
    await expect(page.getByRole("button", { name: /^Importer/ })).toBeDisabled();
    expect(await product(skuA)).toBeNull();

    // Fixed file: preview, then import
    await page.getByLabel("Fichier CSV à importer").setInputFiles({
      name: "catalogue.csv",
      mimeType: "text/csv",
      buffer: csv([
        `${skuA};Test E2E;Produit A;منتج أ;;;bouteille;قارورة;À l'unité;بالوحدة;1;150;oui`,
        `${skuA};;;;;;;;Carton de 6;كرتونة من 6;6;1 380,00;oui`,
        `${skuB};Test E2E;Produit B;منتج ب;;;paquet;علبة;Pack de 4;حزمة من 4;4;400;oui`,
        `JV-01L;;;;;;;;À l'unité;;1;120;`,
      ]),
    });
    await expect(page.getByText("Tout est correct.")).toBeVisible();
    const preview = page.getByRole("table");
    await expect(preview.getByRole("row").filter({ hasText: skuA }).first()).toContainText("Nouveau produit");
    await expect(preview.getByRole("row").filter({ hasText: "JV-01L" })).toContainText("Mise à jour");
    expect(await product(skuA)).toBeNull(); // the check saved nothing

    await page.getByRole("button", { name: "Importer 3 produits" }).click();
    await expect(page.getByText("Import terminé.")).toBeVisible();
    await expect(page.getByText(/2 produits créés, 1 modifiés, 4 formats enregistrés\./)).toBeVisible();
    const a = await product(skuA);
    expect(a?.product_packagings.map((k) => [k.label_fr, Number(k.packaging_prices?.wholesale_price)]).sort()).toEqual([
      ["Carton de 6", 1380],
      ["À l'unité", 150],
    ]);
  });

  test("catalogue export: ';' separator, UTF-8 with BOM, Arabic kept", async () => {
    const res = await page.request.get("/admin/import/catalogue");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="catalogue_\d{4}-\d{2}-\d{2}\.csv"/);
    const body = await res.body();
    expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = body.toString("utf8").slice(1);
    const [head, ...lines] = text.split("\r\n");
    expect(head).toBe(HEADER);
    expect(lines).toContain(`${skuA};Test E2E;Produit A;منتج أ;;;bouteille;قارورة;À l'unité;بالوحدة;1;150,00;oui`);
    expect(lines).toContain(`${skuA};;;;;;;;Carton de 6;كرتونة من 6;6;1380,00;oui`);
  });

  test("list: search and the out-of-stock filter", async () => {
    await page.goto("/admin/produits");
    await page.getByLabel("Rechercher").fill(skuB.toLowerCase());
    await page.getByRole("button", { name: "Filtrer" }).click();
    await expect(page.getByText("1 produit", { exact: true })).toBeVisible();
    await expect(page.locator(`[data-admin-product="${skuB}"]`)).toContainText("Produit B");

    await page.goto("/admin/produits?stock=rupture");
    await expect(page.locator('[data-admin-product="JV-01L"]')).toContainText("1 en rupture");
    await expect(page.locator(`[data-admin-product="${skuB}"]`)).toHaveCount(0);
  });

  test("editor: create a product, change a price (history), stock switch, refused reference", async () => {
    await page.goto("/admin/produits");
    await page.getByRole("link", { name: "+ Nouveau produit" }).click();
    await page.getByLabel("Référence").fill(skuNew);
    await page.getByLabel("Catégorie").selectOption({ label: "Test E2E" });
    await page.getByLabel("Nom d'une unité", { exact: true }).fill("bidon");
    await page.getByLabel("Nom d'une unité (arabe)").fill("دلو");
    await page.getByLabel("Nom", { exact: true }).fill("Produit éditeur");
    await page.getByLabel("الاسم").fill("منتج المحرر");
    await page.getByLabel("Nom du format 1").fill("À l'unité");
    await page.getByLabel("Prix de gros : À l'unité").fill("250");
    await page.getByRole("button", { name: "+ Ajouter un format" }).click();
    await page.getByLabel("Nom du format 2").fill("Carton de 6");
    await page.getByLabel("Contient : Carton de 6").fill("6");
    await page.getByLabel("Prix de gros : Carton de 6").fill("1 440,50");
    await expect(page.getByText(/soit 240,08\sDA par bidon/)).toBeVisible();
    await page.getByRole("button", { name: "Créer le produit" }).click();

    await expect(page).toHaveURL(/\/admin\/produits\/\d+\?cree=1/);
    await expect(page.getByText("Produit créé.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Modifier : Produit éditeur" })).toBeVisible();
    const history = page.getByRole("region", { name: "5. Historique des prix" });
    await expect(history.getByRole("row")).toHaveCount(3); // header + 2 first prices

    // New price + out of stock
    await page.getByLabel("Prix de gros : À l'unité").fill("265");
    await page.getByRole("button", { name: "En stock : Carton de 6" }).click();
    await expect(page.getByRole("button", { name: "En stock : Carton de 6" })).toHaveText("Rupture");
    await expect(page.getByText("Modifications non enregistrées.")).toBeVisible();
    await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
    await expect(page.getByText("Modifications enregistrées.")).toBeVisible();
    await expect(history.getByRole("row").nth(1)).toContainText(/À l'unité\s*250,00\sDA\s*265,00\sDA\s*hausse/);
    await page.reload();
    await expect(page.getByText(/Dernière modification par e2ew\./)).toBeVisible();
    const saved = await product(skuNew);
    expect(saved?.product_packagings.find((k) => k.label_fr === "Carton de 6")?.in_stock).toBe(false);

    // A reference that belongs to another product
    await page.getByLabel("Référence").fill("jv-01l");
    await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "déjà utilisée" })).toHaveText(
      /La référence jv-01l est déjà utilisée par un autre produit\./,
    );
    await page.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect(page.getByLabel("Référence")).toHaveValue(skuNew);
  });

  test("editor: a format used in orders cannot be deleted; an unused one can", async () => {
    const p = (await product(skuNew))!;
    const carton = p.product_packagings.find((k) => k.label_fr === "À l'unité")!;
    const client = await createAccount("client", { company_name: "Client Formats" });
    const res = await supabaseRest("rpc/place_order", {
      method: "POST",
      body: { p_items: [{ packaging_id: carton.id, qty: 1 }], p_client: client.id },
    });
    expect(res.status, await res.text()).toBe(200);

    await page.goto(`/admin/produits/${p.id}`);
    await page.getByRole("button", { name: "Supprimer le format À l'unité" }).click();
    await page.getByRole("button", { name: "Oui, supprimer le format" }).click();
    await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "figure dans des commandes" })).toContainText(
      /Le format «\sÀ l'unité\s» figure dans des commandes/,
    );
    await page.getByRole("button", { name: "Annuler", exact: true }).click();

    await page.getByRole("button", { name: "Supprimer le format Carton de 6" }).click();
    await page.getByRole("button", { name: "Oui, supprimer le format" }).click();
    await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
    await expect(page.getByText("Modifications enregistrées.")).toBeVisible();
    expect((await product(skuNew))?.product_packagings.map((k) => k.label_fr)).toEqual(["À l'unité"]);
  });

  test("photos: two WebP sizes on R2, reordered, deleted (files removed too)", async () => {
    const p = (await product(skuNew))!;
    await page.goto(`/admin/produits/${p.id}`);
    // The upload handler only exists once the page's scripts have run.
    await page.waitForLoadState("networkidle");
    const input = page.locator('input[type="file"]');
    await input.setInputFiles([
      { name: "rouge.png", mimeType: "image/png", buffer: makePng(2400, 1200, [200, 30, 30]) },
      { name: "bleu.png", mimeType: "image/png", buffer: makePng(300, 300, [30, 30, 200]) },
    ]);
    const photos = page.getByRole("list", { name: "Photos du produit" }).locator("[data-photo]");
    await expect(photos).toHaveCount(2, { timeout: 20_000 });
    await expect(photos.first().getByText("Principale", { exact: true })).toBeVisible();

    let imgs = (await product(skuNew))!.product_images.sort((a, b) => a.position - b.position);
    const key = new RegExp(`^products/${p.id}/[0-9a-f-]{36}\\.webp$`);
    expect(imgs.map((i) => i.storage_path)).toEqual([expect.stringMatching(key), expect.stringMatching(key)]);
    for (const i of imgs) expect(i.thumb_path).toBe(i.storage_path.replace(".webp", "_thumb.webp"));
    const first = await page.request.get(publicUrl(imgs[0].storage_path));
    expect(first.headers()["content-type"]).toBe("image/webp");
    expect(first.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    const sizeOf = (url: string) =>
      page.evaluate(async (u) => {
        const bmp = await createImageBitmap(await (await fetch(u)).blob());
        return [bmp.width, bmp.height];
      }, url);
    expect(await sizeOf(publicUrl(imgs[0].storage_path))).toEqual([1200, 600]); // large: 1200 px
    expect(await sizeOf(publicUrl(imgs[0].thumb_path!))).toEqual([320, 160]); // thumbnail: 320 px
    // The editor and the shop lists only load thumbnails
    await expect(photos.first().locator("img")).toHaveAttribute("src", publicUrl(imgs[0].thumb_path!));

    // Second photo becomes the main one
    await photos.nth(1).getByRole("button", { name: "Mettre en premier" }).click();
    await expect
      .poll(async () =>
        (await product(skuNew))!.product_images.sort((a, b) => a.position - b.position).map((i) => i.storage_path),
      )
      .toEqual([imgs[1].storage_path, imgs[0].storage_path]);

    // Delete (with confirmation): row and file are gone
    imgs = (await product(skuNew))!.product_images.sort((a, b) => a.position - b.position);
    await photos.first().getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText(/C'est la photo principale\s:\sla suivante prendra sa place\./)).toBeVisible();
    await page.getByRole("button", { name: "Oui, supprimer la photo" }).click();
    await expect(photos).toHaveCount(1);
    expect((await product(skuNew))!.product_images.map((i) => i.storage_path)).toEqual([imgs[1].storage_path]);
    await expect.poll(async () => (await page.request.get(publicUrl(imgs[0].storage_path))).status()).not.toBe(200);
    expect((await page.request.get(publicUrl(imgs[0].thumb_path!))).status()).not.toBe(200);
    // r2-sign refuses to delete a file that is still in use
    expect((await page.request.get(publicUrl(imgs[1].storage_path))).status()).toBe(200);
  });

  test("bulk photos: summary first, then sent; unknown names are reported", async () => {
    await page.goto("/admin/import");
    await page.waitForLoadState("networkidle");
    await page.getByTestId("bulk-files").setInputFiles([
      { name: `${skuB.toLowerCase()}.png`, mimeType: "image/png", buffer: makePng(200, 200, [10, 150, 10]) },
      { name: `${skuB}-2.png`, mimeType: "image/png", buffer: makePng(200, 200, [10, 10, 150]) },
      { name: "INCONNU-999.png", mimeType: "image/png", buffer: makePng(50, 50, [0, 0, 0]) },
    ]);
    const summary = page.getByTestId("bulk-summary");
    await expect(summary).toContainText(/2\s+photos pour\s+1\s+produit/);
    await expect(summary).toContainText("INCONNU-999.png");
    // Nothing is sent before confirming
    expect((await product(skuB))!.product_images).toHaveLength(0);
    await page.getByRole("button", { name: "Envoyer 2 photos" }).click();
    const report = page.getByTestId("bulk-report");
    await expect(report).toContainText("2 photos envoyées", { timeout: 30_000 });
    await expect(report).toContainText("1 fichier sans produit");
    const b = (await product(skuB))!;
    expect(b.product_images.sort((x, y) => x.position - y.position).map((i) => i.original_name)).toEqual([
      `${skuB.toLowerCase()}.png`,
      `${skuB}-2.png`,
    ]);
  });
});

test("a worker without products.manage cannot open products, import or the export", async ({ page }) => {
  const w = await createAccount("worker");
  const res = await supabaseRest("user_permission_overrides", {
    method: "POST",
    body: { user_id: w.id, permission_key: "products.manage", allowed: false },
  });
  expect(res.status, await res.text()).toBeLessThan(300);
  await loginAndSetPassword(page, w.username, w.password);
  for (const url of ["/admin/produits", "/admin/produits/nouveau", "/admin/import", "/admin/import/catalogue"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/acces-refuse/);
  }
});
