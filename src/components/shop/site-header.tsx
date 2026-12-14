import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Viewer } from "@/lib/auth";
import type { ShopSettings } from "@/lib/settings";
import { LangSwitch } from "@/components/lang-switch";
import { buttonClasses } from "@/components/ui/button";
import { Brand } from "./brand";
import { CartLink } from "./cart-link";
import { HeaderSearch } from "./header-search";

export async function SiteHeader({ viewer, settings }: { viewer: Viewer | null; settings: ShopSettings }) {
  const t = await getTranslations("header");
  return (
    <header className="relative z-20 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-2.5 px-3 py-2.5 sm:px-6 sm:py-4">
        <Brand settings={settings} />
        <Suspense fallback={<div className="h-[52px] min-w-0 flex-[1_1_360px] max-lg:order-last max-lg:basis-full" />}>
          <HeaderSearch />
        </Suspense>
        <nav className="ms-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          <LangSwitch />
          {viewer ? (
            <>
              {viewer.isStaff ? (
                <Link href="/admin" className={buttonClasses("secondary", "lg", "text-ink hover:text-ink")}>
                  {t("admin")}
                </Link>
              ) : null}
              {viewer.permissions.includes("orders.create") ? <CartLink /> : null}
              <Link
                href="/mes-commandes"
                className="flex min-h-11 items-center px-2 font-semibold text-ink no-underline hover:text-primary sm:min-h-[52px] sm:px-4"
              >
                {t("myOrders")}
              </Link>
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
