"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useNotifications } from "@/components/notifications/provider";

/** "Mes commandes" in the header, with a badge for unread order news. */
export function MyOrdersLink() {
  const t = useTranslations("header");
  const tn = useTranslations("notifications");
  const unread = useNotifications()?.unread ?? 0;
  return (
    <Link
      href="/mes-commandes"
      className="flex min-h-11 items-center gap-2 px-2 font-semibold text-ink no-underline hover:text-primary sm:min-h-[52px] sm:px-4"
    >
      {t("myOrders")}
      {unread > 0 ? (
        <span
          className="num inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-badge px-1.5 text-[16px] text-white"
          data-testid="orders-badge"
        >
          <span aria-hidden="true">{unread}</span>
          <span className="sr-only"> {tn("ordersBadge", { count: unread })}</span>
        </span>
      ) : null}
    </Link>
  );
}
