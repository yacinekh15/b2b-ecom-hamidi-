import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createAccount, loginAndSetPassword, loginUI, supabaseRest, tokenFor, SUPABASE_URL } from "./helpers";

// Seed prices (supabase/seed.sql): HT-05L "Carton de 4" 4 850 DA, JV-01L "À l'unité" 120 DA
// (packaging 17), minimum order 5 000 DA.

const card = (page: Page, number: string) => page.locator(`[data-order="${number}"]`);

async function addFromList(page: Page, items: [string, string][]) {
  await page.goto("/");
  for (const [label, qty] of items) await page.getByLabel(label).fill(qty);
  await page.getByRole("button", { name: "Ajouter à ma commande →" }).click();
  await expect(page).toHaveURL(/\/commande$/);
  await expect(page.getByRole("heading", { name: "Récapitulatif" })).toBeVisible();
}

async function sendOrder(page: Page) {
  await page.getByRole("button", { name: "Envoyer ma commande" }).click();
  await expect(page).toHaveURL(/\/mes-commandes\?envoyee=CMD-\d+/);
  const number = new URL(page.url()).searchParams.get("envoyee")!;
  await expect(page.getByText(`Commande n° ${number} envoyée.`)).toBeVisible();
  return number;
}

async function orderId(number: string) {
  const res = await supabaseRest("orders", { query: `?select=id,status,total&order_number=eq.${number}` });
  const [row] = (await res.json()) as { id: number; status: string; total: number }[];
  return row;
}

test.describe("Commandes — client", () => {
  test.describe.configure({ mode: "serial" });
  let client: { username: string; password: string; id: string };

  test.beforeAll(async () => {
    client = await createAccount("client", { company_name: "Client Commandes" });
  });

  test.beforeEach(async ({ page }) => {
    if (client.password !== "Nouveau2026") {
      client.password = await loginAndSetPassword(page, client.username, client.password);
    } else {
      await loginUI(page, client.username, client.password);
      await expect(page).not.toHaveURL(/connexion/);
    }
  });

  test("below the minimum the order cannot be sent, and the database refuses it too", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Quantité Javel 1 L").fill("2");
    await page.getByRole("button", { name: "Ajouter à ma commande →" }).click();
    await expect(page).toHaveURL(/\/commande$/);
    await expect(page.getByText("Minimum de commande : 5 000,00 DA. Il manque encore 4 760,00 DA.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Envoyer ma commande" })).toBeDisabled();

    // Even when called directly, place_order refuses it
    const token = await tokenFor(client.username, client.password);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/place_order`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_items: [{ packaging_id: 17, qty: 2 }] }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/^Montant minimum de commande/);
  });

  test("send, edit, reorder, then cancel an order", async ({ page }) => {
    await addFromList(page, [["Quantité Huile de tournesol 5 L", "2"]]);
    await expect(page.getByTestId("cart-total")).toHaveText("9 700,00 DA");
    await expect(page.getByText("Minimum de commande (5 000,00 DA) atteint.")).toBeVisible();
    await page.getByLabel("Adresse de livraison").fill("5 rue du Marché, Blida");
    await page.getByLabel("Jour de livraison souhaité").selectOption({ index: 2 });
    await page.getByLabel(/Remarque pour notre équipe/).fill("Livrer le matin");
    const number = await sendOrder(page);
    await expect(page.getByRole("link", { name: /Ma commande/ })).toContainText("0");

    const c = card(page, number);
    await expect(c.getByText("En attente")).toBeVisible();
    await expect(c.getByText("Pas encore confirmée : vous pouvez la modifier ou l'annuler.")).toBeVisible();
    await expect(c.getByText("9 700,00 DA")).toBeVisible();
    const db = await orderId(number);
    expect(Number(db.total)).toBe(9700);

    // Detail page
    await c.getByRole("link", { name: "Voir le détail" }).click();
    await expect(page.getByRole("heading", { name: `Commande n° ${number}` })).toBeVisible();
    await expect(page.getByText("5 rue du Marché, Blida")).toBeVisible();
    await expect(page.getByText("Livrer le matin")).toBeVisible();
    await expect(page.getByText("= 8 bidons")).toBeVisible();

    // Edit: 2 → 3 cartons, through "Ma commande"
    await page.goto("/mes-commandes");
    await card(page, number).getByRole("button", { name: "Modifier" }).click();
    await expect(page).toHaveURL(/\/commande$/);
    await expect(page.getByRole("heading", { name: `Modifier la commande ${number}` })).toBeVisible();
    await expect(page.getByLabel("Adresse de livraison")).toHaveValue("5 rue du Marché, Blida");
    await page.getByLabel("Quantité Huile de tournesol 5 L").fill("3");
    await expect(page.getByTestId("cart-total")).toHaveText("14 550,00 DA");
    // the catalog says an order is being edited
    await page.goto("/");
    await expect(page.getByText(`Vous modifiez la commande ${number}`)).toBeVisible();
    await page.getByRole("link", { name: "Revenir à la commande" }).click();
    await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
    await expect(page).toHaveURL(/\/mes-commandes\?modifiee=/);
    await expect(page.getByText(`Commande n° ${number} modifiée.`)).toBeVisible();
    await expect(card(page, number).getByText("14 550,00 DA")).toBeVisible();
    expect(Number((await orderId(number)).total)).toBe(14550);

    // Reorder fills the quick-order list
    await card(page, number).getByRole("button", { name: "Commander à nouveau" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByLabel("Quantité Huile de tournesol 5 L")).toHaveValue("3");
    await expect(page.getByText("1 produit choisi")).toBeVisible();

    // Cancel (asks first)
    await page.goto("/mes-commandes");
    await card(page, number).getByRole("button", { name: "Annuler" }).click();
    await page.getByRole("button", { name: "Non, la garder" }).click();
    await expect(card(page, number).getByText("En attente")).toBeVisible();
    await card(page, number).getByRole("button", { name: "Annuler" }).click();
    await page.getByRole("button", { name: "Oui, annuler la commande" }).click();
    await expect(card(page, number).getByText("Annulée à votre demande.")).toBeVisible();
    await expect(card(page, number).getByRole("button", { name: "Modifier" })).toHaveCount(0);
  });

  test("once confirmed by the staff, the client can no longer edit; the PDF downloads", async ({ page }) => {
    await addFromList(page, [["Quantité Huile de tournesol 5 L", "2"]]);
    const number = await sendOrder(page);
    const { id } = await orderId(number);

    // Keep the edit open while the staff confirms
    await card(page, number).getByRole("button", { name: "Modifier" }).click();
    await expect(page.getByRole("heading", { name: `Modifier la commande ${number}` })).toBeVisible();
    const res = await supabaseRest("orders", {
      method: "PATCH",
      query: `?id=eq.${id}`,
      body: { status: "confirmed" },
    });
    expect(res.status, await res.text()).toBeLessThan(300);

    await page.getByLabel("Quantité Huile de tournesol 5 L").fill("4");
    await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
    await expect(page.getByText("Cette commande a déjà été confirmée par notre équipe")).toBeVisible();
    expect(Number((await orderId(number)).total)).toBe(9700);
    await page.getByRole("button", { name: "Abandonner les modifications" }).click();
    await page.getByRole("button", { name: "Oui, abandonner" }).click();
    await expect(page).toHaveURL(/\/mes-commandes$/);

    const c = card(page, number);
    await expect(c.getByText("Confirmée", { exact: true })).toBeVisible();
    await expect(c.getByRole("button", { name: "Modifier" })).toHaveCount(0);
    await expect(c.getByRole("button", { name: "Annuler" })).toHaveCount(0);

    // Bon de commande
    const downloadPromise = page.waitForEvent("download");
    await c.getByRole("link", { name: "Bon de commande (PDF)" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`bon-de-commande-${number}.pdf`);
    const file = await download.path();
    expect(fs.readFileSync(file).subarray(0, 5).toString()).toBe("%PDF-");

    // The bon de commande stays in French, with real labels, when the site is in Arabic
    const url = new URL(page.url());
    await page.context().addCookies([{ name: "NEXT_LOCALE", value: "ar", url: url.origin }]);
    const pdf = await page.request.get(`/bon-de-commande/${download.url().split("/bon-de-commande/")[1]}`);
    expect(pdf.status()).toBe(200);
    // The document title is stored as UTF-16 text: drop the zero bytes to read it
    const text = (await pdf.body()).toString("latin1").replaceAll("\u0000", "");
    expect(text).toContain(`BON DE COMMANDE N° ${number}`);
    expect(text).not.toContain("receipt.");
    await page.context().addCookies([{ name: "NEXT_LOCALE", value: "fr", url: url.origin }]);
  });

  test("unavailable products are listed when ordering again", async ({ page }) => {
    await addFromList(page, [
      ["Quantité Huile de tournesol 5 L", "2"],
      ["Quantité Javel 1 L", "3"],
    ]);
    const number = await sendOrder(page);
    const off = await supabaseRest("product_packagings", {
      method: "PATCH",
      query: "?id=eq.17",
      body: { in_stock: false },
    });
    expect(off.status).toBeLessThan(300);
    try {
      await card(page, number).getByRole("button", { name: "Commander à nouveau" }).click();
      const box = card(page, number).getByRole("status");
      await expect(box).toContainText("1 produit ajouté à la liste de commande rapide.");
      await expect(box).toContainText("Javel 1 L (À l'unité) — rupture de stock");
      await box.getByRole("link", { name: "Voir la liste →" }).click();
      await expect(page.getByLabel("Quantité Huile de tournesol 5 L")).toHaveValue("2");
    } finally {
      await supabaseRest("product_packagings", { method: "PATCH", query: "?id=eq.17", body: { in_stock: true } });
    }
  });
});

test("another client cannot see someone else's order or its PDF", async ({ page }) => {
  const owner = await createAccount("client", { company_name: "Propriétaire" });
  await loginAndSetPassword(page, owner.username, owner.password);
  await addFromList(page, [["Quantité Huile de tournesol 5 L", "2"]]);
  const number = await sendOrder(page);
  const { id } = await orderId(number);

  await page.context().clearCookies();
  const other = await createAccount("client", { company_name: "Curieux" });
  await loginAndSetPassword(page, other.username, other.password);
  await page.goto(`/mes-commandes/${id}`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  // nothing of the order reaches the browser
  expect(await page.content()).not.toContain(number);
  const pdf = await page.request.get(`/bon-de-commande/${id}`);
  expect(pdf.status()).toBe(404);
  await page.goto("/mes-commandes");
  await expect(page.getByText("Vous n'avez pas encore passé de commande.")).toBeVisible();
});
