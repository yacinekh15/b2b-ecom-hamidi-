import fs from "node:fs";
import { expect, test, type Browser } from "@playwright/test";
import { ADMIN_PASSWORD, ADMIN_USER, createAccount, loginAndSetPassword, loginUI, makePng } from "./helpers";

// The whole story of the brief in one run (seed: minimum order 5 000 DA,
// SD-33C "Pack de 24" 1 680 DA, CF-250 "Carton de 20" 5 600 DA).

async function newPage(browser: Browser) {
  return (await browser.newContext()).newPage();
}

test("full journey: visitor → client order → live for the staff → confirmed → PDF with the logo", async ({
  browser,
}) => {
  test.setTimeout(180_000);

  // The super admin sets a logo (removed again at the end)
  const admin = await newPage(browser);
  await loginUI(admin, ADMIN_USER, ADMIN_PASSWORD);
  await expect(admin).not.toHaveURL(/connexion/);
  await admin.goto("/admin/parametres");
  await admin.locator("#logo-file").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: makePng(160, 80, [11, 94, 168]),
  });
  await expect(admin.getByText("Logo enregistré. Il est déjà visible sur le site.")).toBeVisible();

  try {
    // 1. A visitor sees the catalog but no price is sent
    const visitor = await newPage(browser);
    await visitor.goto("/");
    await expect(visitor.getByText("Les prix de gros sont réservés à nos clients professionnels.")).toBeVisible();
    expect(await visitor.content()).not.toMatch(/1[\s  ]?680|5[\s  ]?600|"price":\d/);
    await visitor.context().close();

    // 2. A new client logs in and must choose a password
    const c = await createAccount("client", { company_name: "Client Parcours" });
    const client = await newPage(browser);
    await loginAndSetPassword(client, c.username, c.password);

    // The staff has the orders screen open
    const w = await createAccount("worker");
    const worker = await newPage(browser);
    await loginAndSetPassword(worker, w.username, w.password);
    await worker.goto("/admin/commandes");
    await worker.waitForTimeout(1500); // Realtime subscription

    // 3. Below the minimum, the order cannot be sent
    await client.goto("/");
    await client.getByLabel("Quantité Boisson gazeuse 33 cl").fill("1");
    await client.getByRole("button", { name: "Ajouter à ma commande →" }).click();
    await expect(client).toHaveURL(/\/commande$/);
    await expect(client.getByRole("button", { name: "Envoyer ma commande" })).toBeDisabled();

    // 4. Quick order with Tab: next quantity field, then send
    await client.goto("/");
    await client.getByLabel("Quantité Boisson gazeuse 33 cl").click();
    await client.keyboard.press("Tab");
    await expect(client.getByLabel("Quantité Café moulu 250 g")).toBeFocused();
    await client.keyboard.type("1");
    await client.getByRole("button", { name: "Ajouter à ma commande →" }).click();
    await expect(client).toHaveURL(/\/commande$/);
    await expect(client.getByText("7 280,00 DA").first()).toBeVisible();
    await client.getByRole("button", { name: "Envoyer ma commande" }).click();
    await expect(client).toHaveURL(/envoyee=CMD-/);
    const number = new URL(client.url()).searchParams.get("envoyee")!;

    // 5. It appears for the staff without reloading; they confirm it
    const row = worker.locator(`[data-admin-order="${number}"]`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await row.click();
    const panel = worker.locator("[data-selected-order]");
    await expect(panel).toHaveAttribute("data-selected-order", number);
    await panel.getByRole("button", { name: "Confirmer la commande →" }).click();
    await expect(panel.getByText(/Commande passée à «\sConfirmée\s»/)).toBeVisible();

    // 6. The client sees the new status and the notice, and can no longer edit
    await client.goto("/mes-commandes");
    await expect(client.getByText("Nouvelles informations", { exact: true })).toBeVisible();
    await expect(client.getByRole("link", { name: `Commande ${number} : Confirmée` })).toBeVisible();
    const card = client.locator(`[data-order="${number}"]`);
    await expect(card.getByRole("button", { name: "Modifier" })).toHaveCount(0);

    // 7. The bon de commande downloads, with the logo embedded
    const download = client.waitForEvent("download");
    await card.getByRole("link", { name: "Bon de commande (PDF)" }).click();
    const file = fs.readFileSync((await (await download).path())!);
    expect(file.subarray(0, 5).toString()).toBe("%PDF-");
    expect(file.toString("latin1")).toContain("/Subtype /Image");

    await client.context().close();
    await worker.context().close();
  } finally {
    await admin.goto("/admin/parametres");
    await admin.getByRole("button", { name: "Retirer le logo" }).click();
    await admin.getByRole("button", { name: "Oui, retirer le logo" }).click();
    await expect(admin.getByText("Logo retiré.")).toBeVisible();
    await admin.context().close();
  }
});
