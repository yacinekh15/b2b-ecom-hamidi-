import { expect, test, type Page } from "@playwright/test";
import { createAccount, loginAndSetPassword, supabaseRest } from "./helpers";

// Seed data used here (supabase/seed.sql), list sorted by name:
//   SD-33C Boisson gazeuse 33 cl  — single format "Pack de 24", 1 680 DA
//   CF-250 Café moulu 250 g       — default "Carton de 20", 5 600 DA
//   HT-05L Huile de tournesol 5 L — "À l'unité" 1 250 DA / "Carton de 4" 4 850 DA (packaging id 2)
//   JV-01L Javel 1 L              — "Carton de 12" out of stock

const row = (page: Page, sku: string) => page.locator(`[data-product-row="${sku}"]`);

test.describe("Catalogue — visiteur", () => {
  test("landing page: products in a grid, no price, links to the catalogue", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre fournisseur en gros, simple et rapide");
    const cards = page.getByTestId("landing-products").getByRole("listitem");
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThan(1);
    expect(await cards.count()).toBeLessThanOrEqual(12);
    const html = await page.content();
    expect(html).not.toMatch(/"price":\d|wholesale_price/);
    expect(await page.locator("main").innerText()).not.toMatch(/\d,\d\d\s?DA/);
    await expect(page.getByRole("link", { name: "Se connecter", exact: true }).first()).toBeVisible();

    // A card opens the product sheet
    await cards.first().getByRole("link").click();
    await expect(page).toHaveURL(/\/produit\/\d+/);

    // "Voir le catalogue" opens the full list
    await page.goto("/");
    await page.getByRole("link", { name: "Voir le catalogue" }).first().click();
    await expect(page).toHaveURL(/\/catalogue$/);
    await expect(page.getByRole("heading", { name: "Commande rapide" })).toBeVisible();
  });

  test("no price is shown or even sent to a visitor", async ({ page }) => {
    await page.goto("/catalogue");
    await expect(page.getByRole("heading", { name: "Commande rapide" })).toBeVisible();
    await expect(page.getByText("Les prix de gros sont réservés à nos clients professionnels.")).toBeVisible();
    await expect(
      row(page, "HT-05L").getByRole("link", { name: "Se connecter pour voir le prix et commander" }),
    ).toBeVisible();
    await expect(page.locator("input[data-qty]")).toHaveCount(0);
    // Prices are not in the HTML nor in the React payload
    const html = await page.content();
    expect(html).not.toMatch(/4[\s  ]?850|1[\s  ]?250,00|wholesale_price|"price":\d/);
    expect(await page.locator("main").innerText()).not.toMatch(/\d,\d\d\s?DA/);

    await page.goto("/produit/1");
    await expect(page.getByRole("heading", { name: "Huile de tournesol 5 L" })).toBeVisible();
    expect(await page.content()).not.toMatch(/4[\s  ]?850|"price":\d/);
    await expect(page.getByRole("link", { name: "Se connecter pour voir le prix et commander" })).toBeVisible();
  });

  test("a visitor cannot choose 'Déjà commandés'", async ({ page }) => {
    await page.goto("/catalogue");
    await expect(page.getByRole("link", { name: "Tous" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Déjà commandés" })).toHaveCount(0);
  });
});

test.describe("Catalogue — client", () => {
  test.describe.configure({ mode: "serial" });
  let client: { username: string; password: string; id: string };

  test.beforeAll(async () => {
    client = await createAccount("client", { company_name: "Client Catalogue" });
  });

  test.beforeEach(async ({ page }) => {
    // first test sets the password; later tests log in with it
    if (client.password !== "Nouveau2026") {
      client.password = await loginAndSetPassword(page, client.username, client.password);
    } else {
      await page.goto("/connexion");
      await page.getByLabel("Nom d'utilisateur").fill(client.username);
      await page.getByLabel("Mot de passe", { exact: true }).fill(client.password);
      await page.getByRole("button", { name: "Se connecter" }).click();
      await expect(page).not.toHaveURL(/connexion/);
    }
    await page.goto("/");
  });

  test("Tab jumps between quantities and the bar adds everything to the order", async ({ page }) => {
    const ht = row(page, "HT-05L");
    await expect(ht.getByText("4 850,00 DA").filter({ visible: true })).toBeVisible();
    await expect(ht.getByText("Votre prix").filter({ visible: true })).toHaveCount(0);

    const first = page.getByLabel("Quantité Boisson gazeuse 33 cl");
    await expect(first).toHaveCount(1);
    await first.click();
    await page.keyboard.type("2");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Quantité Café moulu 250 g")).toBeFocused();
    await page.keyboard.type("3");
    await page.keyboard.press("Shift+Tab");
    await expect(first).toBeFocused();

    await expect(page.getByText("2 produits choisis")).toBeVisible();
    await expect(page.getByText("Total : 20 160,00 DA")).toBeVisible();
    await expect(row(page, "CF-250").getByText("16 800,00 DA").filter({ visible: true })).toBeVisible();

    // The draft survives a reload
    await page.reload();
    await expect(page.getByLabel("Quantité Café moulu 250 g")).toHaveValue("3");

    // Reset asks first
    await page.getByRole("button", { name: "Tout remettre à 0" }).click();
    await page.getByRole("button", { name: "Non, garder" }).click();
    await expect(page.getByText("2 produits choisis")).toBeVisible();

    await page.getByRole("button", { name: "Ajouter à ma commande →" }).click();
    await expect(page).toHaveURL(/\/commande$/);
    await expect(page.getByRole("link", { name: /Ma commande/ })).toContainText("2");
    await page.goto("/");
    await expect(page.getByText("Aucun produit choisi")).toBeVisible();
  });

  test("out-of-stock format cannot be ordered", async ({ page }) => {
    const jv = row(page, "JV-01L");
    await jv.getByRole("radio", { name: "Carton de 12 · rupture" }).click();
    await expect(jv.getByText("Rupture de stock")).toBeVisible();
    await expect(jv.locator("input[data-qty]")).toHaveCount(0);
  });

  test("special price for this client is shown with the normal price struck", async ({ page }) => {
    const res = await supabaseRest("client_prices", {
      method: "POST",
      body: { client_id: client.id, packaging_id: 2, price: 4500 },
      prefer: "resolution=merge-duplicates",
    });
    expect(res.status, await res.text()).toBeLessThan(300);
    await page.reload();
    const ht = row(page, "HT-05L");
    await expect(ht.getByText("4 500,00 DA").filter({ visible: true })).toBeVisible();
    await expect(ht.getByText("Votre prix").filter({ visible: true })).toBeVisible();
    await expect(ht.getByLabel("Prix normal 4 850,00 DA").filter({ visible: true })).toBeVisible();
  });

  test("details open one at a time", async ({ page }) => {
    const ht = row(page, "HT-05L");
    const cf = row(page, "CF-250");
    await ht.getByRole("button", { name: "Détails" }).filter({ visible: true }).click();
    await expect(ht.getByText("Formats de vente")).toBeVisible();
    await expect(ht.getByRole("link", { name: "Voir la fiche complète →" })).toBeVisible();
    await cf.getByRole("button", { name: "Détails" }).filter({ visible: true }).click();
    await expect(cf.getByText("Formats de vente")).toBeVisible();
    await expect(ht.getByText("Formats de vente")).toHaveCount(0);
  });

  test("search suggests products and opens the filtered list", async ({ page }) => {
    const box = page.getByRole("combobox", { name: "Rechercher" });
    await box.fill("tournesol");
    const option = page.getByRole("option", { name: /Huile de tournesol 5 L/ });
    await expect(option).toBeVisible();
    await expect(option).toContainText("dès");

    await box.fill("HT-05");
    await expect(page.getByRole("option", { name: /Huile de tournesol 5 L/ })).toBeVisible();
    await box.press("ArrowDown");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/produit\/1$/);

    await page.getByRole("combobox", { name: "Rechercher" }).fill("huile");
    await page.getByRole("button", { name: "Voir tous les résultats dans la liste →" }).click();
    await expect(page).toHaveURL(/\/\?q=huile/);
    await expect(page.getByText("Résultats pour « huile »")).toBeVisible();
    await expect(row(page, "HT-05L")).toBeVisible();
    await expect(row(page, "HO-01L")).toBeVisible();
    await expect(row(page, "SC-01K")).toHaveCount(0);
  });

  test("product page: choose the format and add to the order", async ({ page }) => {
    await page.goto("/produit/1");
    await expect(page.getByRole("heading", { name: "Huile de tournesol 5 L" })).toBeVisible();
    await page.getByRole("radio", { name: /À l'unité/ }).check();
    const qty = page.getByLabel("Quantité Huile de tournesol 5 L");
    await qty.fill("5");
    await expect(page.getByText("Sous-total : 6 250,00 DA")).toBeVisible();
    await page.getByRole("button", { name: "Ajouter à ma commande" }).click();
    await expect(page.getByRole("status")).toContainText("Ajouté à votre commande.");
    await expect(page.getByRole("link", { name: /Ma commande/ }).first()).toContainText("1"); // each test has its own browser storage
  });

  test("an unknown product shows a not-found page", async ({ page }) => {
    // The page streams (loading.tsx), so the status may be 200; the content is the not-found page
    await page.goto("/produit/999999");
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });
});
