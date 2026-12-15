import { expect, test, type Browser, type Page } from "@playwright/test";
import { createAccount, loginAndSetPassword, supabaseRest } from "./helpers";

// Seed: HT-05L "Carton de 4" = 4 850 DA. Minimum order 5 000 DA.

async function newPage(browser: Browser) {
  const ctx = await browser.newContext();
  return ctx.newPage();
}

async function clientSendsOrder(page: Page, qty = "2") {
  await page.goto("/");
  await page.getByLabel("Quantité Huile de tournesol 5 L").fill(qty);
  await page.getByRole("button", { name: "Ajouter à ma commande →" }).click();
  await expect(page.getByRole("heading", { name: "Récapitulatif" })).toBeVisible();
  await page.getByRole("button", { name: "Envoyer ma commande" }).click();
  await expect(page).toHaveURL(/envoyee=CMD-/);
  return new URL(page.url()).searchParams.get("envoyee")!;
}

const adminRow = (page: Page, number: string) => page.locator(`[data-admin-order="${number}"]`);
const panel = (page: Page) => page.locator("[data-selected-order]");

test.describe("Commandes — employé", () => {
  test.describe.configure({ mode: "serial" });
  let worker: { username: string; password: string };
  let client: { username: string; password: string; id: string };
  let workerPage: Page;
  let clientPage: Page;

  test.beforeAll(async ({ browser }) => {
    const w = await createAccount("worker");
    const c = await createAccount("client", { company_name: "Client Suivi", phone: "0661 22 33 44" });
    workerPage = await newPage(browser);
    clientPage = await newPage(browser);
    worker = { username: w.username, password: await loginAndSetPassword(workerPage, w.username, w.password) };
    client = { ...c, password: await loginAndSetPassword(clientPage, c.username, c.password) };
  });

  test.afterAll(async () => {
    await workerPage.context().close();
    await clientPage.context().close();
  });

  test("a new order appears live, then goes through every step; the client is told", async () => {
    test.setTimeout(120_000);
    await workerPage.goto("/admin/commandes");
    await expect(workerPage.getByRole("heading", { name: "Commandes", exact: true })).toBeVisible();
    // let the Realtime subscription start
    await workerPage.waitForTimeout(1500);
    const bell = workerPage.getByTestId("bell-count");
    const bellBefore = (await bell.count()) ? Number(await bell.textContent()) : 0;

    const number = await clientSendsOrder(clientPage);

    // Live: list and bell update without reloading
    await expect(adminRow(workerPage, number)).toBeVisible({ timeout: 15_000 });
    await expect(workerPage.getByTestId("bell-count")).toHaveText(String(bellBefore + 1));
    await expect(workerPage.getByText("Nouvelle commande reçue : la liste est à jour.")).toBeVisible();

    await adminRow(workerPage, number).click();
    await expect(panel(workerPage)).toHaveAttribute("data-selected-order", number);
    await expect(panel(workerPage).getByText("Client Suivi")).toBeVisible();
    await expect(panel(workerPage).getByRole("link", { name: "Appeler 0661 22 33 44" })).toHaveAttribute(
      "href",
      "tel:0661223344",
    );

    // Bell: the notification leads to the order
    await workerPage.getByRole("button", { name: /^Notifications/ }).click();
    await expect(workerPage.getByRole("button", { name: new RegExp(`Nouvelle commande ${number}`) })).toBeVisible();
    await workerPage.keyboard.press("Escape");

    // Status flow: one big button per step
    for (const [button, label] of [
      ["Confirmer la commande →", "Confirmée"],
      ["Commencer la préparation →", "En préparation"],
      ["Marquer comme prête →", "Prête"],
    ] as const) {
      await panel(workerPage).getByRole("button", { name: button }).click();
      await expect(panel(workerPage).getByText(new RegExp(`Commande passée à «\\s${label}\\s»`))).toBeVisible();
    }

    // The client sees the news on "Mes commandes" (badge + notices) and can no longer edit
    await clientPage.goto("/");
    await expect(clientPage.getByTestId("orders-badge")).toHaveText(/3/);
    await clientPage.goto("/mes-commandes");
    await expect(clientPage.getByText("Nouvelles informations", { exact: true })).toBeVisible();
    await expect(clientPage.getByRole("link", { name: `Commande ${number} : Confirmée` })).toBeVisible();
    await expect(clientPage.getByRole("link", { name: `Commande ${number} : Prête` })).toBeVisible();
    const card = clientPage.locator(`[data-order="${number}"]`);
    await expect(card.getByText("Prête : elle part bientôt en livraison.")).toBeVisible();
    await expect(card.getByRole("button", { name: "Modifier" })).toHaveCount(0);
    await clientPage.getByRole("button", { name: "J'ai compris" }).click();
    await expect(clientPage.getByText("Nouvelles informations", { exact: true })).toHaveCount(0);
    await expect(clientPage.getByTestId("orders-badge")).toHaveCount(0);

    // Last step, then the history lists every step with who did it
    await panel(workerPage).getByRole("button", { name: "Marquer comme livrée →" }).click();
    await expect(panel(workerPage).getByText(/Commande passée à «\sLivrée\s»/)).toBeVisible();
    await expect(panel(workerPage).getByRole("button", { name: /→$/ })).toHaveCount(0);
    const history = panel(workerPage).getByRole("listitem");
    await expect(history.filter({ hasText: "par le client" })).toHaveCount(1);
    await expect(history.filter({ hasText: `par ${worker.username}` })).toHaveCount(4);
  });

  test("staff edits the products (no minimum for staff) and can cancel", async () => {
    const number = await clientSendsOrder(clientPage);
    await workerPage.goto(`/admin/commandes?q=${number}`);
    await adminRow(workerPage, number).click();

    await panel(workerPage).getByRole("button", { name: "Modifier les produits" }).click();
    await workerPage.getByLabel("Quantité Huile de tournesol 5 L Carton de 4").fill("1");
    await workerPage.getByLabel("Rechercher un produit à ajouter").fill("javel");
    await workerPage.getByRole("button", { name: /Javel 1 L/ }).click();
    await expect(workerPage.getByLabel("Format")).toHaveValue(/\d+/);
    await workerPage.getByRole("button", { name: "Ajouter", exact: true }).click();
    await workerPage.getByRole("button", { name: "Enregistrer les produits" }).click();
    await expect(panel(workerPage).getByText("Produits enregistrés.")).toBeVisible();
    await expect(panel(workerPage).getByText("4 970,00 DA").last()).toBeVisible(); // 4 850 + 120, below the minimum

    await panel(workerPage).getByRole("button", { name: "Annuler la commande" }).click();
    await workerPage.getByRole("button", { name: "Oui, annuler la commande" }).click();
    await expect(panel(workerPage).getByText("Annulée").first()).toBeVisible();

    await clientPage.goto("/mes-commandes");
    await expect(
      clientPage
        .locator(`[data-order="${number}"]`)
        .getByText("Annulée par notre équipe. Appelez-nous pour en savoir plus."),
    ).toBeVisible();
  });

  test("phone order: pick the client, his prices are shown, the order is saved for him", async () => {
    const res = await supabaseRest("rpc/set_client_discount", {
      method: "POST",
      body: { p_client: client.id, p_percent: 10 },
    });
    expect(res.status, await res.text()).toBeLessThan(300);
    await workerPage.goto("/admin/commandes");
    await workerPage.getByRole("link", { name: "+ Commande par téléphone" }).click();
    await workerPage.getByLabel(/Rechercher un client/).fill(client.username);
    await workerPage.getByRole("button", { name: new RegExp(client.username) }).click();
    await expect(workerPage.getByTestId("phone-client")).toHaveText("Client Suivi");

    // 10 % off 4 850 = 4 365
    await workerPage.getByLabel("Quantité Huile de tournesol 5 L").fill("1");
    await expect(workerPage.getByText("Total : 4 365,00 DA").first()).toBeVisible();
    await workerPage.getByRole("button", { name: "Enregistrer la commande →" }).click();
    await workerPage.getByLabel("Remarque pour notre équipe").fill("Commande prise par téléphone");
    await workerPage.getByRole("button", { name: "Enregistrer la commande", exact: true }).click();

    await expect(workerPage).toHaveURL(/\/admin\/commandes\?onglet=toutes&id=\d+/);
    await expect(panel(workerPage).getByText("Client Suivi")).toBeVisible();
    await expect(panel(workerPage).getByText("4 365,00 DA").last()).toBeVisible();
    await expect(panel(workerPage).getByText("Commande prise par téléphone")).toBeVisible();

    // The client sees it in "Mes commandes"
    await clientPage.goto("/mes-commandes");
    await expect(clientPage.getByText("4 365,00 DA").first()).toBeVisible();
  });

  test("search by order number or client name", async () => {
    await workerPage.goto("/admin/commandes?onglet=toutes");
    await workerPage.getByPlaceholder("Client ou n° de commande…").fill("Client Suivi");
    await workerPage.getByRole("button", { name: "Rechercher" }).click();
    await expect(workerPage).toHaveURL(/q=Client\+Suivi/);
    const rows = workerPage.locator("[data-admin-order]");
    await expect(rows.first()).toBeVisible();
    for (const t of await rows.allTextContents()) expect(t).toContain("Client Suivi");
  });
});

test("a worker without orders.manage cannot open the orders screen", async ({ page }) => {
  const w = await createAccount("worker");
  const res = await supabaseRest("user_permission_overrides", {
    method: "POST",
    body: { user_id: w.id, permission_key: "orders.manage", allowed: false },
  });
  expect(res.status, await res.text()).toBeLessThan(300);
  await loginAndSetPassword(page, w.username, w.password);
  await page.goto("/admin/commandes");
  await expect(page).toHaveURL(/acces-refuse/);
  await page.goto("/admin/commandes/telephone");
  await expect(page).toHaveURL(/acces-refuse/);
});
