import { expect, test } from "@playwright/test";
import { createAccount, loginAndSetPassword, loginUI, supabaseRest } from "./helpers";

const SHOTS = process.env.E2E_SHOTS; // folder for screenshots, when set

test("menu bar: Accueil opens the landing page, Catalogue the order list", async ({ page }) => {
  const { username, password } = await createAccount("client", { company_name: "Épicerie Menu" });
  await loginAndSetPassword(page, username, password);

  const nav = page.getByRole("navigation", { name: "Menu principal" });
  await expect(nav.getByRole("link", { name: "Catalogue" })).toHaveAttribute("aria-current", "page");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/client-catalogue.png` });

  await nav.getByRole("link", { name: "Accueil" }).click();
  await expect(page).toHaveURL(/\/accueil$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Votre fournisseur en gros, simple et rapide");
  await expect(nav.getByRole("link", { name: "Accueil" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Commander maintenant" })).toHaveAttribute("href", "/");
  // Still no prices on the landing page, even for a client
  expect(await page.locator("main").innerText()).not.toMatch(/\d,\d\d\s?DA/);

  await nav.getByRole("link", { name: "Catalogue" }).click();
  await expect(page.getByRole("heading", { name: "Commande rapide" })).toBeVisible();
});

test("a visitor's menu has Accueil and Catalogue, no account links", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Menu principal" });
  await expect(nav.getByRole("link", { name: "Accueil" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Mon compte" })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Déconnexion" })).toHaveCount(0);
  await page.goto("/mon-compte");
  await expect(page).toHaveURL(/\/connexion\?suivant=%2Fmon-compte/);
});

test("a client edits their details and password, then signs out", async ({ page }) => {
  const { username, password, id } = await createAccount("client", { company_name: "Épicerie Profil" });
  const pw = await loginAndSetPassword(page, username, password);

  await page.getByRole("navigation", { name: "Menu principal" }).getByRole("link", { name: "Mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Mon compte", level: 1 })).toBeVisible();
  await expect(page.getByTestId("account-username")).toHaveText(username);
  await expect(page.getByText("Épicerie Profil")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/account.png`, fullPage: true });

  // Details: a wrong phone is refused in plain words, then a good one is saved
  await page.getByLabel("Nom et prénom").fill("Karim Benali");
  await page.getByLabel("Téléphone").fill("abc");
  await page.getByRole("button", { name: "Enregistrer mes informations" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Ce numéro de téléphone n'est pas valide");
  await page.getByLabel("Téléphone").fill("0661 22 33 44");
  await page.getByLabel("Adresse de livraison").fill("12 rue des Oliviers, Blida");
  await page.getByRole("button", { name: "Enregistrer mes informations" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Vos informations sont enregistrées." })).toBeVisible();
  const [row] = (await (
    await supabaseRest(`profiles?id=eq.${id}&select=full_name,phone,address,company_name`)
  ).json()) as {
    full_name: string;
    phone: string;
    address: string;
    company_name: string;
  }[];
  expect(row).toEqual({
    full_name: "Karim Benali",
    phone: "0661 22 33 44",
    address: "12 rue des Oliviers, Blida",
    company_name: "Épicerie Profil",
  });

  // Password: the current one is checked
  await page.goto("/mon-compte");
  await page.getByLabel("Mot de passe actuel").fill("Mauvais2026");
  await page.getByLabel("Nouveau mot de passe").fill("Encore2027");
  await page.getByLabel("Retapez le mot de passe").fill("Encore2027");
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Le mot de passe actuel n'est pas le bon.");
  await page.getByLabel("Mot de passe actuel").fill(pw);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Votre mot de passe est changé." })).toBeVisible();
  await expect(page.getByLabel("Mot de passe actuel")).toHaveValue("");

  // Sign out from the menu bar
  await page.getByRole("navigation", { name: "Menu principal" }).getByRole("button", { name: "Déconnexion" }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await page.goto("/mon-compte");
  await expect(page).toHaveURL(/\/connexion/);

  // The old password no longer works, the new one does
  await loginUI(page, username, pw);
  await expect(page.getByText("Identifiant ou mot de passe incorrect")).toBeVisible();
  await loginUI(page, username, "Encore2027");
  await expect(page).toHaveURL(/\/$/);
});

test("Arabic: the account page and the menu are right to left", async ({ page }) => {
  const { username, password } = await createAccount("client");
  await loginAndSetPassword(page, username, password);
  await page.goto("/mon-compte");
  await page.getByRole("group", { name: "Langue du site" }).getByText("العربية").click();
  await page.getByRole("button", { name: "Enregistrer mes informations" }).click();
  await expect(page.getByRole("heading", { name: "حسابي", level: 1 })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  if (SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SHOTS}/account-ar-phone.png`, fullPage: true });
  }
  await expect(
    page.getByRole("navigation", { name: "القائمة الرئيسية" }).getByRole("link", { name: "حسابي" }),
  ).toHaveAttribute("aria-current", "page");
});
