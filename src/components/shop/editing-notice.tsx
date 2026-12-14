"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCart } from "@/lib/order-store";

/** While a pending order is being edited, says so on every shop page but the order page. */
export function EditingNotice() {
  const t = useTranslations("cart");
  const pathname = usePathname();
  const { editing } = useCart();
  if (!editing || pathname === "/commande") return null;
  return (
    <div role="status" className="border-b border-amber-200 bg-amber-100 text-amber-900">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 sm:px-6">
        <span className="font-semibold">{t("editingNotice", { number: editing.number })}</span>
        <Link href="/commande" className="font-bold text-amber-900 underline hover:text-amber-950">
          {t("backToEdit")}
        </Link>
      </div>
    </div>
  );
}
