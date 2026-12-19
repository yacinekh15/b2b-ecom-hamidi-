import { expect, test } from "@playwright/test";
import {
  adminUsers,
  createAccount,
  loginAndSetPassword,
  loginUI,
  tokenFor,
  ADMIN_PASSWORD,
  ADMIN_USER,
} from "./helpers";

test.describe("Connexion", () => {
  test("a visitor is sent to the login page for protected pages", async ({ page }) => {
    for (const p of ["/commande", "/mes-commandes", "/admin/commandes"]) {
      await page.goto(p);
      await expect(page).toHaveURL(new RegExp(`/connexion\\?suivant=${encodeURIComponent(p)}`));
    }
    await expect(page.getByRole("heading", { name: "Espace client" })).toBeVisible();
    await expect(page.getByText("Mot de passe oublié ou pas encore de compte ?")).toBeVisible();
  });

  test("wrong password shows one generic message", async ({ page }) => {
    await loginUI(page, ADMIN_USER, "pas-le-bon");
    await expect(page.locator("#login-error")).toHaveText("Identifiant ou mot de passe incorrect.");
    await loginUI(page, "personne.inconnue", "x");
    await expect(page.locator("#login-error")).toHaveText("Identifiant ou mot de passe incorrect.");
  });

  test("first login forces a new password, then the client lands on the catalog", async ({ page }) => {
    const c = await createAccount("client", { company_name: "Épicerie Test" });
    await loginUI(page, c.username.toUpperCase(), c.password); // username is case-insensitive
    await expect(page).toHaveURL(/\/premiere-connexion/);
    await expect(page.getByRole("heading", { name: "Bienvenue, Épicerie Test" })).toBeVisible();

    // No other page is reachable before the password is changed
    await page.goto("/mes-commandes");
    await expect(page).toHaveURL(/\/premiere-connexion/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/premiere-connexion/);

    // Live checklist; button disabled until all rules pass
    const submit = page.getByRole("button", { name: "Enregistrer et continuer" });
    await page.getByLabel("Nouveau mot de passe").fill("court1");
    await expect(submit).toBeDisabled();
    await page.getByLabel("Nouveau mot de passe").fill("Nouveau2026");
    await page.getByLabel("Retapez le mot de passe").fill("Nouveau2025");
    await expect(submit).toBeDisabled();
    await page.getByLabel("Retapez le mot de passe").fill("Nouveau2026");
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await expect(page.getByRole("link", { name: "Mes commandes" })).toBeVisible();

    // Log out, log in again with the new password: straight to the catalog
    await page.getByRole("button", { name: "Déconnexion" }).first().click();
    await expect(page).toHaveURL(/\/connexion/);
    await loginUI(page, c.username, "Nouveau2026");
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });

  test("staff land in the administration", async ({ page }) => {
    await loginUI(page, ADMIN_USER, ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/admin\/tableau-de-bord/);
    await expect(page.getByRole("navigation", { name: "Administration" })).toBeVisible();
  });

  test("login returns to the page that was asked for", async ({ page }) => {
    await page.goto("/admin/commandes");
    await page.getByLabel("Nom d'utilisateur").fill(ADMIN_USER);
    await page.getByLabel("Mot de passe", { exact: true }).fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/admin\/commandes/);
  });

  test("a client cannot open the administration", async ({ page }) => {
    const c = await createAccount("client");
    await loginAndSetPassword(page, c.username, c.password);
    await page.goto("/admin/commandes");
    await expect(page).toHaveURL(/\/acces-refuse/);
  });

  test("a deactivated account cannot log in, and an open session is ended", async ({ browser }) => {
    const c = await createAccount("client");
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const pw = await loginAndSetPassword(page, c.username, c.password);

    const off = await adminUsers({ action: "set_active", user_id: c.id, active: false });
    expect(off.json.ok).toBe(true);

    // Already logged in: signed out on the next request
    await page.goto("/mes-commandes");
    await expect(page).toHaveURL(/\/connexion/);
    await expect(page.getByText("Votre compte a été désactivé", { exact: false })).toBeVisible();

    // New login attempt: clear message
    await loginUI(page, c.username, pw);
    await expect(page.locator("#login-error")).toHaveText("Ce compte est désactivé. Appelez-nous pour le réactiver.");

    // Re-activated: works again
    await adminUsers({ action: "set_active", user_id: c.id, active: true });
    await loginUI(page, c.username, pw);
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await ctx.close();
  });

  test("password reset by staff forces a new first login", async ({ page }) => {
    const c = await createAccount("client");
    await loginAndSetPassword(page, c.username, c.password);
    await page.getByRole("button", { name: "Déconnexion" }).first().click();
    const reset = await adminUsers({ action: "reset_password", user_id: c.id });
    expect(reset.json.ok).toBe(true);
    await loginAndSetPassword(page, c.username, String(reset.json.temp_password), "Encore2026x");
  });

  test("'Rester connecté' off keeps only session cookies", async ({ page, context }) => {
    await loginUI(page, ADMIN_USER, ADMIN_PASSWORD, { remember: false });
    await expect(page).toHaveURL(/\/admin/);
    const auth = (await context.cookies()).filter((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
    expect(auth.length).toBeGreaterThan(0);
    for (const c of auth) expect(c.expires).toBe(-1);
  });

  test("the user's language is applied at login", async ({ page }) => {
    const c = await createAccount("client");
    const pw = await loginAndSetPassword(page, c.username, c.password);
    await page.getByRole("button", { name: "العربية" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.getByRole("button", { name: "خروج" }).first().click();
    await page.context().clearCookies();
    await loginUI(page, c.username, pw);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });

  test("too many wrong passwords for one username are slowed down", async ({ page }) => {
    const c = await createAccount("client");
    for (let i = 0; i < 6; i++) await loginUI(page, c.username, "faux" + i);
    await loginUI(page, c.username, "faux-encore");
    await expect(page.locator("#login-error")).toContainText("Trop d'essais");
  });
});

test.describe("Comptes (Edge Function)", () => {
  test("a worker without 'users.create_client' cannot create a client", async () => {
    const w = await createAccount("worker");
    // Workers must change their password too, but the API check does not depend on it
    const token = await tokenFor(w.username, w.password);
    const res = await adminUsers({ action: "create", role: "client", username: "e2e.refuse" + Date.now() }, token);
    expect(res.status).toBe(403);
    expect(res.json.error).toBe("Permission refusée");
    const res2 = await adminUsers({ action: "create", role: "worker", username: "e2e.refuse" + Date.now() }, token);
    expect(res2.status).toBe(403);
  });
});
