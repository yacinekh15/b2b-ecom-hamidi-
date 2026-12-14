"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export type AdminNavItem = {
  href: string;
  key: "dashboard" | "orders" | "products" | "import" | "clients" | "permissions" | "settings";
  /** false = shown greyed out under "Super admin uniquement" */
  allowed: boolean;
  superOnly?: boolean;
  badge?: number;
};

export function AdminNav({ items }: { items: AdminNavItem[] }) {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();
  const main = items.filter((i) => !i.superOnly && i.allowed);
  const sup = items.filter((i) => i.superOnly);

  const link = (i: AdminNavItem) => {
    const active = pathname === i.href || pathname.startsWith(i.href + "/");
    return (
      <Link
        key={i.href}
        href={i.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center justify-between gap-2 rounded-lg px-3.5 py-3 font-semibold no-underline",
          active ? "bg-primary text-white hover:text-white" : "text-ink hover:bg-gray-100 hover:text-ink",
        )}
      >
        <span>{t(i.key)}</span>
        {i.badge ? (
          <span className="min-w-[26px] rounded-[13px] bg-amber-100 px-1.5 text-center text-[14px] text-amber-800">
            {i.badge}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <nav
      aria-label={t("label")}
      className="flex flex-[1_1_220px] flex-col gap-1 rounded-[14px] border border-line bg-surface p-3"
    >
      {main.map(link)}
      {sup.length ? (
        <>
          <div className="mt-2 border-t border-gray-200 px-3.5 pt-2.5 pb-0.5 text-[14px] text-muted">
            {t("superOnly")}
          </div>
          {sup.map((i) =>
            i.allowed ? (
              link(i)
            ) : (
              <span key={i.href} aria-disabled="true" className="px-3.5 py-3 font-semibold text-gray-500">
                {t(i.key)}
              </span>
            ),
          )}
        </>
      ) : null}
      <Link href="/" className="mt-2 border-t border-gray-200 px-3.5 pt-3 pb-1 text-[15px] font-semibold">
        {t("viewShop")}
      </Link>
    </nav>
  );
}
