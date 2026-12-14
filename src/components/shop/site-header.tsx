import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Viewer } from "@/lib/auth";
import type { ShopSettings } from "@/lib/settings";
import { LangSwitch } from "@/components/lang-switch";
import { buttonClasses } from "@/components/ui/button";
import { Brand } from "./brand";

function CartIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M3 4h2l2.4 11h11.2L21 8H6.2" />
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
    </svg>
  );
}

export async function SiteHeader({ viewer, settings }: { viewer: Viewer | null; settings: ShopSettings }) {
  const t = await getTranslations("header");
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-4 px-4 py-4 sm:px-6">
        <Brand settings={settings} />
        <form action="/" method="get" role="search" className="flex min-w-0 flex-[1_1_360px] gap-2">
          <label htmlFor="q" className="sr-only">
            {t("search")}
          </label>
          <input
            id="q"
            name="q"
            type="search"
            placeholder={t("searchPlaceholder")}
            className="h-[52px] min-w-0 flex-1 rounded-[10px] border-2 border-line-strong bg-surface px-4"
          />
          <button type="submit" className={buttonClasses("primary", "lg", "shrink-0 px-4")}>
            {t("search")}
          </button>
        </form>
        <nav className="flex flex-wrap items-center gap-2">
          <LangSwitch />
          {viewer ? (
            <>
              {viewer.isStaff ? (
                <Link href="/admin" className={buttonClasses("secondary", "lg")}>
                  {t("admin")}
                </Link>
              ) : null}
              <Link href="/commande" className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}>
                <CartIcon />
                {t("myCart")}
              </Link>
              <Link
                href="/mes-commandes"
                className="flex min-h-[52px] items-center px-4 font-semibold text-ink no-underline hover:text-primary"
              >
                {t("myOrders")}
              </Link>
              <form action="/deconnexion" method="post">
                <button
                  type="submit"
                  className="min-h-11 px-3 font-semibold text-gray-700 underline underline-offset-2 hover:text-ink"
                >
                  {t("logout")}
                </button>
              </form>
            </>
          ) : (
            <Link href="/connexion" className={buttonClasses("primary", "lg", "text-white hover:text-white")}>
              {t("login")}
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
