import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";

/** Unknown product, someone else's order, mistyped address… */
export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className="shop-root mx-auto flex max-w-[560px] flex-col gap-4 px-6 py-16">
      <h1 className="m-0 text-[30px] font-bold">{t("title")}</h1>
      <p className="m-0 text-muted">{t("text")}</p>
      <Link href="/catalogue" className={buttonClasses("primary", "lg", "self-start text-white hover:text-white")}>
        {t("back")}
      </Link>
    </main>
  );
}
