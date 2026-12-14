import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_PASSWORD, ADMIN_USER, createAccount, loginAndSetPassword, loginUI } from "./helpers";

// Accessibility (WCAG 2.1 A/AA, contrast included) and phone layout: every
// main screen at 360 px wide, without horizontal scrolling, in both languages.

test.use({ viewport: { width: 360, height: 780 } });

async function check(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `${url} accessibility`).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${url} is wider than the phone screen`).toBeLessThanOrEqual(0);
}

async function toArabic(page: Page) {
  await page.getByRole("button", { name: "العربية" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
}

test("visitor screens", async ({ page }) => {
  for (const url of ["/", "/connexion", "/produit/1", "/?q=huile"]) await check(page, url);
  await page.goto("/");
  await toArabic(page);
  for (const url of ["/", "/connexion"]) await check(page, url);
});

test("client screens", async ({ page }) => {
  test.setTimeout(120_000);
  const c = await createAccount("client", { company_name: "Client Accessibilité" });
  await loginAndSetPassword(page, c.username, c.password);
  await page.goto("/");
  await page.getByLabel("Quantité Café moulu 250 g").filter({ visible: true }).fill("1");
  await page
    .getByRole("button", { name: /Ajouter/ })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/commande$/);
  await page.getByRole("button", { name: "Envoyer ma commande" }).click();
  await expect(page).toHaveURL(/envoyee=CMD-/);

  for (const url of ["/", "/commande", "/mes-commandes", "/produit/1"]) await check(page, url);
  await toArabic(page);
  for (const url of ["/", "/mes-commandes"]) await check(page, url);
});

test("staff screens", async ({ page }) => {
  test.setTimeout(180_000);
  await loginUI(page, ADMIN_USER, ADMIN_PASSWORD);
  await expect(page).not.toHaveURL(/connexion/);
  const screens = [
    "/admin/tableau-de-bord",
    "/admin/commandes",
    "/admin/commandes/telephone",
    "/admin/produits",
    "/admin/produits/1",
    "/admin/produits/nouveau",
    "/admin/import",
    "/admin/clients",
    "/admin/permissions",
    "/admin/parametres",
  ];
  for (const url of screens) await check(page, url);
  await toArabic(page);
  try {
    for (const url of ["/admin/tableau-de-bord", "/admin/commandes", "/admin/clients", "/admin/parametres"]) {
      await check(page, url);
    }
  } finally {
    // the admin's language is saved in the profile: put French back for the other tests
    await page.getByRole("button", { name: "Français" }).first().click();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  }
});

test("keyboard focus is shown with a 3 px amber outline", async ({ page }) => {
  await page.goto("/connexion");
  await page.getByLabel("Nom d'utilisateur").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const style = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`;
  });
  expect(style).toBe("3px solid rgb(245, 158, 11)");
});
