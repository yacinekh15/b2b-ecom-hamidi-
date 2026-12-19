"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useNotifications } from "@/components/notifications/provider";
import { cn } from "@/lib/utils";

type Item = { key: string; href: string; label: string; icon: React.ReactNode; active: boolean; badge?: number };

const icons = {
  home: <path d="M3 11.5L12 4l9 7.5M5.5 9.5V20h5v-6h3v6h5V9.5" />,
  catalog: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  orders: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  account: (
    <>
      <circle cx="12" cy="8.5" r="3.8" />
      <path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
    </>
  ),
  logout: (
    <>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 17l-5-5 5-5" />
      <path d="M5 12h11" />
    </>
  ),
};

function Icon({ children, flip }: { children: React.ReactNode; flip?: boolean }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("flex-none", flip && "rtl:-scale-x-100")}
    >
      {children}
    </svg>
  );
}

const itemClass =
  "flex min-h-12 flex-none items-center gap-2 rounded-[10px] px-3 font-semibold whitespace-nowrap no-underline sm:px-3.5";

/**
 * Second row of the shop header: Accueil, Catalogue, and for signed-in
 * users Mes commandes, Mon compte and Déconnexion. Large, with text.
 */
export function MainNav({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("header");
  const tn = useTranslations("notifications");
  const pathname = usePathname();
  const params = useSearchParams();
  const unread = useNotifications()?.unread ?? 0;

  // "/" is the landing page for visitors (unless they searched), the catalogue for users
  const filtered = ["q", "cat", "tri", "page"].some((k) => params.has(k));
  const rootIsLanding = !signedIn && !filtered;
  const homeHref = signedIn ? "/accueil" : "/";
  const catalogHref = signedIn ? "/" : "/catalogue";

  const items: Item[] = [
    {
      key: "home",
      href: homeHref,
      label: t("home"),
      icon: <Icon>{icons.home}</Icon>,
      active: pathname === "/accueil" || (pathname === "/" && rootIsLanding),
    },
    {
      key: "catalog",
      href: catalogHref,
      label: t("catalog"),
      icon: <Icon>{icons.catalog}</Icon>,
      active: pathname === "/catalogue" || (pathname === "/" && !rootIsLanding),
    },
  ];
  if (signedIn) {
    items.push(
      {
        key: "orders",
        href: "/mes-commandes",
        label: t("myOrders"),
        icon: <Icon>{icons.orders}</Icon>,
        active: pathname.startsWith("/mes-commandes"),
        badge: unread,
      },
      {
        key: "account",
        href: "/mon-compte",
        label: t("myAccount"),
        icon: <Icon>{icons.account}</Icon>,
        active: pathname.startsWith("/mon-compte"),
      },
    );
  }

  return (
    <nav aria-label={t("mainNav")} className="border-t border-line bg-gray-50">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-1 px-2 py-1.5 sm:gap-2 sm:px-5">
        {items.map((it) => (
          <Link
            key={it.key}
            href={it.href}
            aria-current={it.active ? "page" : undefined}
            className={cn(
              itemClass,
              it.active
                ? "bg-primary-tint text-primary shadow-[inset_0_-3px_0_var(--color-primary)] hover:text-primary"
                : "text-ink hover:bg-gray-200 hover:text-ink",
            )}
          >
            {it.icon}
            {it.label}
            {it.badge ? (
              <span
                className="num inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-badge px-1.5 text-[16px] text-white"
                data-testid="orders-badge"
              >
                <span aria-hidden="true">{it.badge}</span>
                <span className="sr-only"> {tn("ordersBadge", { count: it.badge })}</span>
              </span>
            ) : null}
          </Link>
        ))}
        {signedIn ? (
          <form action="/deconnexion" method="post" className="ms-auto flex-none">
            <button type="submit" className={cn(itemClass, "text-red-800 hover:bg-red-50")}>
              <Icon flip>{icons.logout}</Icon>
              {t("logout")}
            </button>
          </form>
        ) : null}
      </div>
    </nav>
  );
}
