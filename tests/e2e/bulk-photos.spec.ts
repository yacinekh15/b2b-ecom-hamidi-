import fs from "node:fs";
import JSZip from "jszip";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_PASSWORD, ADMIN_USER, IMAGES_BASE_URL, loginUI, makePng, supabaseRest } from "./helpers";

/*
 * Bulk photos at scale (brief 7.6): 500 photos in one ZIP for 100 products,
 * a mapping CSV, an unknown file; pause/resume; the report; dropping the same
 * ZIP again skips everything; "Remplacer" removes the old photos and files.
 */

const N_PRODUCTS = 100;
const PER_PRODUCT = 5;

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36).toUpperCase();
const ref = (i: number) => `LOT${stamp}-${String(i).padStart(3, "0")}`;
let page: Page;
let zip: Buffer;

async function images(sku: string) {
  const res = await supabaseRest("products", {
    query: `?select=id,product_images(storage_path,thumb_path,original_name,position)&sku=eq.${encodeURIComponent(sku)}`,
  });
  const [p] = (await res.json()) as {
    id: number;
    product_images: { storage_path: string; thumb_path: string; original_name: string; position: number }[];
  }[];
  return p.product_images.sort((a, b) => a.position - b.position);
}

test.beforeAll(async ({ browser }) => {
  // 100 products through the same import function as the CSV screen
  const rows = Array.from({ length: N_PRODUCTS }, (_, i) => ({
    line: i + 2,
    reference: ref(i + 1),
    categorie: "Test lot photos",
    nom_fr: `Produit lot ${i + 1}`,
    nom_ar: `منتج ${i + 1}`,
    format_fr: "À l'unité",
    format_ar: "بالوحدة",
    contient: "1",
    prix: "100",
    visible: "non",
  }));
  const res = await supabaseRest("rpc/import_products", {
    method: "POST",
    body: { p_rows: rows, p_dry_run: false, p_hide_missing_formats: false },
  });
  expect(res.status, await res.text()).toBe(200);

  // 500 photos: REF.png (main) and REF-2.png … REF-5.png, in sub-folders
  const z = new JSZip();
  for (let i = 1; i <= N_PRODUCTS; i++) {
    for (let n = 1; n <= PER_PRODUCT; n++) {
      const name = n === 1 ? `${ref(i)}.png` : `${ref(i)}-${n}.png`;
      z.file(`photos/lot-${Math.ceil(i / 25)}/${name}`, makePng(64 + n * 8, 48, [(i * 7) % 255, n * 40, 120]));
    }
  }
  z.file("__MACOSX/._ignore.png", "junk");
  z.file("photos/inconnu.png", makePng(20, 20, [0, 0, 0]));
  zip = await z.generateAsync({ type: "nodebuffer" });

  page = await (await browser.newContext()).newPage();
  await loginUI(page, ADMIN_USER, ADMIN_PASSWORD);
  await expect(page).not.toHaveURL(/connexion/);
});

test.afterAll(async () => {
  await page?.context().close();
});

async function open() {
  await page.goto("/admin/import");
  await page.waitForLoadState("networkidle");
}

test("500 photos from a ZIP (+ mapping CSV): summary, pause/resume, report", async () => {
  test.setTimeout(10 * 60_000);
  await open();
  await page.getByTestId("bulk-files").setInputFiles([
    { name: "photos.zip", mimeType: "application/zip", buffer: zip },
    // a photo with another name, attached through the mapping CSV
    { name: "IMG_4521.png", mimeType: "image/png", buffer: makePng(90, 60, [250, 200, 0]) },
    {
      name: "correspondance.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(`\uFEFFfichier;reference\r\nIMG_4521.png;${ref(1)}\r\n`),
    },
  ]);

  const summary = page.getByTestId("bulk-summary");
  await expect(summary).toContainText(/501\s+photos pour\s+100\s+produits/, { timeout: 60_000 });
  await expect(summary).toContainText("inconnu.png");
  await expect(summary).not.toContainText("_ignore");
  expect(await images(ref(1))).toHaveLength(0); // nothing sent yet

  await page.getByRole("button", { name: "Envoyer 501 photos" }).click();
  const progress = page.getByTestId("bulk-progress");
  await expect(progress).toContainText(/[1-9]\d* \/ 501 photos envoyées/, { timeout: 60_000 });

  // Pause: the count stops moving; then resume
  await page.getByRole("button", { name: "Mettre en pause" }).click();
  await expect(progress).toContainText("en pause");
  await page.waitForTimeout(4000); // photos already started may still finish
  const a = await progress.getByRole("status").innerText();
  await page.waitForTimeout(3000);
  expect(await progress.getByRole("status").innerText()).toBe(a);
  await page.getByRole("button", { name: "Reprendre" }).click();

  const report = page.getByTestId("bulk-report");
  await expect(report).toContainText("501 photos envoyées", { timeout: 8 * 60_000 });
  await expect(report).toContainText("0 photo en échec");
  await expect(report).toContainText("1 fichier sans produit");

  // Product 1: REF, REF-2 … REF-5, then the mapped photo; both sizes on R2
  const imgs = await images(ref(1));
  expect(imgs.map((i) => i.original_name)).toEqual([
    `${ref(1)}.png`,
    `${ref(1)}-2.png`,
    `${ref(1)}-3.png`,
    `${ref(1)}-4.png`,
    `${ref(1)}-5.png`,
    "IMG_4521.png",
  ]);
  for (const i of [imgs[0], imgs[5]]) {
    expect((await page.request.get(`${IMAGES_BASE_URL}/${i.storage_path}`)).status()).toBe(200);
    expect((await page.request.get(`${IMAGES_BASE_URL}/${i.thumb_path}`)).status()).toBe(200);
  }
  expect(await images(ref(N_PRODUCTS))).toHaveLength(PER_PRODUCT);

  // The report downloads as CSV
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger le rapport (CSV)" }).click();
  const csv = fs.readFileSync(await (await dl).path(), "utf8");
  expect(csv.startsWith("\uFEFFfichier;reference;resultat;detail")).toBe(true);
  expect(csv).toContain(`${ref(7)}-3.png;${ref(7).toLowerCase()};envoyée;`);
  expect(csv).toContain("inconnu.png;;aucun produit;");

  // "Sans photo" counter and filter on the products list
  await page.goto("/admin/produits?photo=sans&q=" + encodeURIComponent(ref(1)));
  await expect(page.locator("main").getByRole("status").first()).toHaveText("Aucun produit");
  await expect(page.getByTestId("without-photo")).toContainText("sans photo");
});

test("dropping the same ZIP again skips every photo already sent", async () => {
  await open();
  await page.getByTestId("bulk-files").setInputFiles({ name: "photos.zip", mimeType: "application/zip", buffer: zip });
  const summary = page.getByTestId("bulk-summary");
  await expect(summary).toContainText("500 photos sont déjà en ligne", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Rien à envoyer" })).toBeDisabled();
});

test("a product that already has photos: Ignorer, then Remplacer (old files removed)", async () => {
  const before = await images(ref(2));
  expect(before).toHaveLength(PER_PRODUCT);
  const drop = async () => {
    await open();
    await page.getByTestId("bulk-files").setInputFiles({
      name: `${ref(2)}-9.png`,
      mimeType: "image/png",
      buffer: makePng(120, 80, [20, 160, 200]),
    });
    await expect(page.getByTestId("bulk-summary")).toContainText("1 produit a déjà des photos. Que faire ?");
  };

  await drop();
  await page.getByLabel("Ignorer ces produits").check();
  await expect(page.getByRole("button", { name: "Rien à envoyer" })).toBeDisabled();

  await page.getByLabel("Remplacer les photos existantes").check();
  await page.getByRole("button", { name: "Envoyer 1 photo" }).click();
  await expect(page.getByTestId("bulk-report")).toContainText("1 photo envoyée", { timeout: 60_000 });
  const after = await images(ref(2));
  expect(after.map((i) => i.original_name)).toEqual([`${ref(2)}-9.png`]);
  // The replaced files are gone from R2
  await expect
    .poll(async () => (await page.request.get(`${IMAGES_BASE_URL}/${before[0].storage_path}`)).status())
    .not.toBe(200);
  expect((await page.request.get(`${IMAGES_BASE_URL}/${before[0].thumb_path}`)).status()).not.toBe(200);
});
