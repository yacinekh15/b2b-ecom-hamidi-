import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { requirePermission } from "@/lib/auth";
import { getAdminCategories } from "@/lib/admin-products";
import { ProductEditor } from "@/components/admin/product-editor";

export default async function NewProductPage() {
  const [, locale] = await Promise.all([
    requirePermission("products.manage", "/admin/produits/nouveau"),
    getLocale() as Promise<Locale>,
  ]);
  const [categories, t] = await Promise.all([getAdminCategories(locale), getTranslations("adminProducts.editor")]);
  return (
    <>
      <Link href="/admin/produits" className="self-start font-semibold">
        {t("back")}
      </Link>
      <h1 className="m-0 text-[30px] leading-tight font-bold">{t("newTitle")}</h1>
      <ProductEditor product={null} categories={categories} photos={null} history={null} lastChange={t("newHint")} />
    </>
  );
}
