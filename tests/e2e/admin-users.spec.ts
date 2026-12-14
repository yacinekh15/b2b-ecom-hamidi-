import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  adminUsers,
  ADMIN_PASSWORD,
  ADMIN_USER,
  createAccount,
  loginAndSetPassword,
  loginUI,
  makePng,
  supabaseRest,
  SUPABASE_URL,
  tokenFor,
  uniqueName,
} from "./helpers";

// Seed (supabase/seed.sql): HT-05L "Huile de tournesol 5 L", format "Carton de 4" 4 850 DA (packaging id 2);
// CF-250 "Café moulu 250 g", "Carton de 20" 5 600 DA.

const row = (page: Page, sku: string) => page.locator(`[data-product-row="${sku}"]`);

async function newLoggedIn(browser: Browser, username: string, password: string) {
  const page = await (await browser.newContext()).newPage();
  await loginUI(page, username, password);
  await expect(page).not.toHaveURL(/connexion/);
  return page;
}

async function openManage(page: Page, id: string) {
  await page.goto(`/admin/clients?gerer=${id}#gerer`);
  const panel = page.locator("#gerer");
  await expect(panel).toBeVisible();
  return panel;
}

test.describe("Clients et employés — super admin", () => {
  test.describe.configure({ mode: "serial" });
  let admin: Page;

  test.beforeAll(async ({ browser }) => {
    admin = await newLoggedIn(browser, ADMIN_USER, ADMIN_PASSWORD);
  });
  test.afterAll(async () => {
    await admin.context().close();
  });

  test("new client: credentials shown once, and they work", async ({ browser }) => {
    const name = `Supérette ${uniqueName("e2e")}`;
    const username = uniqueName("e2en");
    await admin.goto("/admin/clients");
    await admin.getByRole("button", { name: "+ Nouveau client" }).click();
    await admin.getByLabel("Nom du commerce").fill(name);
    await admin.getByLabel("Personne à contacter").fill("Karim");
    await admin.getByLabel("Téléphone").fill("0550 11 22 33");
    await admin.getByLabel("Nom d'utilisateur").fill(username);
    await admin.getByRole("button", { name: "Créer le compte" }).click();

    const card = admin.getByTestId("credentials");
    await expect(card).toBeVisible();
    await expect(card.getByTestId("cred-username")).toHaveText(username);
    const password = (await card.getByTestId("cred-password").textContent())!.trim();
    expect(password.length).toBeGreaterThanOrEqual(8);
    await expect(card.getByRole("button", { name: "Copier les identifiants" })).toBeVisible();
    const wa = card.getByRole("link", { name: "Envoyer par WhatsApp" });
    await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/213550112233\?text=/);

    // The list shows the new client
    await admin.goto(`/admin/clients?q=${encodeURIComponent(username)}`);
    await expect(admin.locator(`[data-user="${username}"]`)).toContainText(name);

    // The client logs in and must choose a password
    const client = await (await browser.newContext()).newPage();
    await loginAndSetPassword(client, username, password);
    await client.context().close();
  });

  test("taken username gives a plain message", async () => {
    await admin.goto("/admin/clients");
    await admin.getByRole("button", { name: "+ Nouveau client" }).click();
    await admin.getByLabel("Nom du commerce").fill("Doublon");
    await admin.getByLabel("Nom d'utilisateur").fill(ADMIN_USER);
    await admin.getByRole("button", { name: "Créer le compte" }).click();
    await expect(admin.getByText("Ce nom d'utilisateur existe déjà. Choisissez-en un autre.")).toBeVisible();
  });

  test("reset password, deactivate and reactivate ask first and take effect", async ({ browser }) => {
    const c = await createAccount("client", { company_name: "Client Gestion" });
    const panel = await openManage(admin, c.id);

    await panel.getByRole("button", { name: "Réinitialiser le mot de passe" }).click();
    await admin.getByRole("button", { name: "Non, revenir" }).click();
    await panel.getByRole("button", { name: "Réinitialiser le mot de passe" }).click();
    await admin.getByRole("button", { name: "Oui, réinitialiser" }).click();
    const card = panel.getByTestId("credentials");
    await expect(card).toBeVisible();
    const password = (await card.getByTestId("cred-password").textContent())!.trim();
    expect(password).not.toBe(c.password);
    // the old password no longer works, the new one does
    await expect(tokenFor(c.username, c.password)).rejects.toThrow();
    await tokenFor(c.username, password);

    await panel.getByRole("button", { name: "Désactiver le compte" }).click();
    await expect(admin.getByRole("dialog")).toContainText("Désactiver le compte de « Client Gestion »");
    await admin.getByRole("button", { name: "Oui, désactiver" }).click();
    await expect(panel.getByText("Compte désactivé.")).toBeVisible();

    const blocked = await (await browser.newContext()).newPage();
    await loginUI(blocked, c.username, password);
    await expect(blocked).toHaveURL(/connexion/);
    await expect(blocked.getByText(/Identifiant ou mot de passe incorrect|Ce compte est désactivé/)).toBeVisible();

    await panel.getByRole("button", { name: "Réactiver le compte" }).click();
    await admin.getByRole("button", { name: "Oui, réactiver" }).click();
    await expect(panel.getByText("Compte réactivé.")).toBeVisible();
    await loginUI(blocked, c.username, password);
    await expect(blocked).toHaveURL(/premiere-connexion/);
    await blocked.context().close();
  });

  test("discount and special price are saved and shown to the client", async ({ browser }) => {
    const c = await createAccount("client", { company_name: "Client Remise" });
    const clientPage = await (await browser.newContext()).newPage();
    const pw = await loginAndSetPassword(clientPage, c.username, c.password);

    const panel = await openManage(admin, c.id);
    await panel.getByLabel("Remise sur tout le catalogue").fill("10");
    await panel.getByRole("button", { name: "+ Ajouter un prix spécial" }).click();
    await panel.getByLabel("Rechercher un produit").fill("tournesol");
    await panel.getByRole("button", { name: /Huile de tournesol 5 L · Carton de 4/ }).click();
    await panel.getByRole("textbox", { name: "Prix spécial : Huile de tournesol 5 L Carton de 4" }).fill("4000");
    await panel.getByRole("button", { name: "Enregistrer" }).click();
    await expect(panel.getByText("Modifications enregistrées.")).toBeVisible();

    const res = await supabaseRest("client_prices", { query: `?client_id=eq.${c.id}&select=packaging_id,price` });
    expect(await res.json()).toEqual([{ packaging_id: 2, price: 4000 }]);

    await clientPage.goto("/");
    await expect(row(clientPage, "HT-05L").getByText("4 000,00 DA").filter({ visible: true })).toBeVisible();
    // 10 % off 5 600 DA
    await expect(row(clientPage, "CF-250").getByText("5 040,00 DA").filter({ visible: true })).toBeVisible();

    // Removing the special price brings back the discounted price (4 850 − 10 %)
    await admin.reload();
    await panel.getByRole("button", { name: "Retirer le prix spécial : Huile de tournesol 5 L Carton de 4" }).click();
    await panel.getByRole("button", { name: "Enregistrer" }).click();
    await expect(panel.getByText("Modifications enregistrées.")).toBeVisible();
    await clientPage.reload();
    await expect(row(clientPage, "HT-05L").getByText("4 365,00 DA").filter({ visible: true })).toBeVisible();
    expect(pw).toBeTruthy();
    await clientPage.context().close();
  });

  test("a worker without « Gérer les comptes clients » cannot create a client", async ({ browser }) => {
    const w = await createAccount("worker");
    const page = await (await browser.newContext()).newPage();
    await loginAndSetPassword(page, w.username, w.password);
    await page.goto("/admin/clients");
    await expect(page.getByRole("heading", { name: "Clients et employés" })).toBeVisible();
    await expect(page.getByRole("button", { name: "+ Nouveau client" })).toHaveCount(0);
    // no Employés tab for a worker
    await expect(page.getByRole("link", { name: /Employés/ })).toHaveCount(0);

    // The Edge Function refuses too, whatever the screen shows
    const token = await tokenFor(w.username, "Nouveau2026");
    const r = await adminUsers({ action: "create", role: "client", username: uniqueName("e2ex") }, token);
    expect(r.status).toBe(403);

    // With an override « Autorisé », the button appears
    await admin.goto(`/admin/permissions?employe=${w.id}`);
    await admin.getByLabel("Exception : Gérer les comptes clients").selectOption("allow");
    await expect(admin.getByText("Enregistré.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "+ Nouveau client" })).toBeVisible();

    await admin.getByLabel("Exception : Gérer les comptes clients").selectOption("role");
    await expect(admin.getByText("Enregistré.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "+ Nouveau client" })).toHaveCount(0);
    await page.context().close();
  });
});

test.describe("Permissions — super admin", () => {
  test.describe.configure({ mode: "serial" });

  test("turning « Voir les prix » off for clients removes every price from their screens", async ({ browser }) => {
    const c = await createAccount("client");
    const clientPage = await (await browser.newContext()).newPage();
    await loginAndSetPassword(clientPage, c.username, c.password);
    await clientPage.goto("/");
    await expect(row(clientPage, "HT-05L").getByText("4 850,00 DA").filter({ visible: true })).toBeVisible();

    const admin = await newLoggedIn(browser, ADMIN_USER, ADMIN_PASSWORD);
    await admin.goto("/admin/permissions");
    const sw = admin.getByRole("switch", { name: "Voir les prix — Clients" });
    await expect(sw).toHaveAttribute("aria-checked", "true");
    // super admin column is not a switch
    await expect(admin.locator('[data-permission="prices.view"]')).toContainText("Toujours");
    // meaningless cells show a dash, not a switch
    await expect(admin.getByRole("switch", { name: "Gérer toutes les commandes — Clients" })).toHaveCount(0);
    try {
      await sw.click();
      await expect(sw).toHaveAttribute("aria-checked", "false");
      await expect(sw).toBeEnabled(); // saved

      await clientPage.reload();
      await expect(row(clientPage, "HT-05L")).toBeVisible();
      const html = await clientPage.content();
      expect(html).not.toMatch(/4[\s  ]?850|wholesale_price|"price":\d/);
    } finally {
      await admin.reload();
      const again = admin.getByRole("switch", { name: "Voir les prix — Clients" });
      if ((await again.getAttribute("aria-checked")) === "false") await again.click();
      await expect(again).toHaveAttribute("aria-checked", "true");
      await expect(again).toBeEnabled(); // saved
    }
    await clientPage.reload();
    await expect(row(clientPage, "HT-05L").getByText("4 850,00 DA").filter({ visible: true })).toBeVisible();
    await clientPage.context().close();
    await admin.context().close();
  });
});

test.describe("Paramètres et tableau de bord", () => {
  test.describe.configure({ mode: "serial" });
  let admin: Page;

  test.beforeAll(async ({ browser }) => {
    admin = await newLoggedIn(browser, ADMIN_USER, ADMIN_PASSWORD);
  });
  test.afterAll(async () => {
    await admin.context().close();
  });

  test("settings: minimum order and receipt footer are saved; bad amount gets a plain message", async () => {
    await admin.goto("/admin/parametres");
    const min = admin.getByLabel("Montant minimum par commande");
    const footer = admin.getByLabel("Texte en bas du bon");
    const oldMin = await min.inputValue();
    const oldFooter = await footer.inputValue();
    try {
      await min.fill("abc");
      await admin.getByRole("button", { name: "Enregistrer" }).click();
      await expect(admin.getByText("Écrivez un montant en chiffres, par exemple 5000.")).toBeVisible();

      await min.fill("6 500");
      await footer.fill("Merci — test E2E");
      await admin.getByRole("button", { name: "Enregistrer" }).click();
      await expect(admin.getByText("Paramètres enregistrés.")).toBeVisible();
      await admin.reload();
      await expect(min).toHaveValue(/^6\s500$/);
      await expect(footer).toHaveValue("Merci — test E2E");

      // "Annuler" puts back the saved values
      await footer.fill("brouillon");
      await admin.getByRole("button", { name: "Annuler" }).click();
      await expect(footer).toHaveValue("Merci — test E2E");

      const pdf = await admin.request.get("/admin/parametres/exemple-bon");
      expect(pdf.status()).toBe(200);
      expect(pdf.headers()["content-type"]).toBe("application/pdf");
    } finally {
      await admin.reload();
      await min.fill(oldMin);
      await footer.fill(oldFooter);
      await admin.getByRole("button", { name: "Enregistrer" }).click();
      await expect(admin.getByText("Paramètres enregistrés.")).toBeVisible();
    }
  });

  test("settings: logo upload shows it in the headers; removal asks first", async ({ browser }) => {
    await admin.goto("/admin/parametres");
    await admin.locator("#logo-file").setInputFiles({
      name: "logo.png",
      mimeType: "image/png",
      buffer: makePng(120, 60, [200, 30, 30]),
    });
    await expect(admin.getByText("Logo enregistré. Il est déjà visible sur le site.")).toBeVisible();
    await expect(admin.getByTestId("logo-preview")).toBeVisible();
    const src = await admin.getByTestId("logo-preview").getAttribute("src");
    expect(src).toMatch(/\/branding\/logo-\d+-[a-z0-9]+\.png$/);

    // The shop header shows it to visitors
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto("/");
    await expect(visitor.locator(`header img[src="${src}"]`)).toBeVisible();

    // A text file renamed .png is refused
    await admin.locator("#logo-file").setInputFiles({
      name: "faux.png",
      mimeType: "text/plain",
      buffer: Buffer.from("pas une image"),
    });
    await expect(admin.getByText("Choisissez une image PNG ou JPG.")).toBeVisible();

    await admin.getByRole("button", { name: "Retirer le logo" }).click();
    await expect(admin.getByRole("dialog")).toContainText("Retirer le logo ?");
    await admin.getByRole("button", { name: "Oui, retirer le logo" }).click();
    await expect(admin.getByText("Logo retiré.")).toBeVisible();
    await expect(admin.getByTestId("logo-preview")).toHaveCount(0);
    // the old file is deleted from storage
    const gone = await fetch(src!);
    expect(gone.status).toBeGreaterThanOrEqual(400);
    await visitor.reload();
    await expect(visitor.locator("header img")).toHaveCount(0);
    await visitor.context().close();
  });

  test("dashboard shows this week's numbers and the clients to call", async () => {
    const c = await createAccount("client", { company_name: "Client Silencieux", phone: "0661 22 33 44" });
    const count = async (query: string) => {
      const r = await supabaseRest("orders", { query, prefer: "count=exact" });
      return Number(r.headers.get("content-range")?.split("/")[1]);
    };
    const pending = await count("?select=id&status=eq.pending&limit=1");

    await admin.goto("/admin/tableau-de-bord");
    await expect(admin.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    const tile = admin.getByRole("link", { name: /à confirmer/ });
    await expect(tile).toContainText(String(pending).replace(/\B(?=(\d{3})+(?!\d))/g, " "));
    await expect(admin.getByText("commandé cette semaine")).toBeVisible();
    await expect(admin.getByRole("heading", { name: /Produits les plus commandés/ })).toBeVisible();

    // A client who never ordered can be called (list is capped at 10, so look for it when it fits)
    const idle = admin.locator(`[data-idle="${c.username}"]`);
    if (await idle.count()) {
      await expect(idle.getByRole("link", { name: "Appeler Client Silencieux" })).toHaveAttribute(
        "href",
        "tel:0661223344",
      );
    }
    await tile.click();
    await expect(admin).toHaveURL(/\/admin\/commandes/);
  });

  test("a worker without « Voir les prix » gets the dashboard without any amount", async ({ browser }) => {
    const w = await createAccount("worker");
    const page = await (await browser.newContext()).newPage();
    await loginAndSetPassword(page, w.username, w.password);
    const res = await supabaseRest("user_permission_overrides", {
      method: "POST",
      body: { user_id: w.id, permission_key: "prices.view", allowed: false },
    });
    expect(res.status, await res.text()).toBeLessThan(300);

    // The database itself sends no amount
    const token = await tokenFor(w.username, "Nouveau2026");
    const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/dashboard_stats`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    const stats = await rpc.json();
    expect(stats.week_total).toBeNull();
    for (const p of stats.top_products) expect(p.amount).toBeNull();

    await page.goto("/admin/tableau-de-bord");
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText("commandé cette semaine")).toHaveCount(0);
    expect(await page.content()).not.toMatch(/\d,\d\d(\s|&nbsp;|\u00a0)DA/);
    await page.context().close();
  });

  test("a worker without « Voir le tableau de bord » is refused", async ({ browser }) => {
    const w = await createAccount("worker");
    const page = await (await browser.newContext()).newPage();
    await loginAndSetPassword(page, w.username, w.password);
    const res = await supabaseRest("user_permission_overrides", {
      method: "POST",
      body: { user_id: w.id, permission_key: "reports.view", allowed: false },
    });
    expect(res.status, await res.text()).toBeLessThan(300);
    await page.goto("/admin/tableau-de-bord");
    await expect(page).toHaveURL(/acces-refuse/);
    await page.context().close();
  });
});
