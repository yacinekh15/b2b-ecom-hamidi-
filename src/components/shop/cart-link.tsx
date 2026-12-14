"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCart } from "@/lib/order-store";
import { buttonClasses } from "@/components/ui/button";

export function CartLink() {
  const t = useTranslations("header");
  const { count } = useCart();
  return (
    <Link
      href="/commande"
      className={buttonClasses("secondary", "lg", "text-ink hover:text-ink max-sm:h-11 max-sm:px-2.5")}
    >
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
      <span className="max-sm:sr-only">{t("myCart")}</span>
      <span
        className="num inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-badge px-1.5 text-[16px] text-white"
        aria-label={t("cartCount", { count })}
      >
        {count}
      </span>
    </Link>
  );
}
