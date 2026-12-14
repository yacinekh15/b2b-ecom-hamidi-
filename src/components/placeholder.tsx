import { getTranslations } from "next-intl/server";

export async function Placeholder({ title }: { title: string }) {
  const t = await getTranslations("placeholder");
  return (
    <main className="mx-auto max-w-[1200px] px-4 pt-7 pb-10 sm:px-6">
      <h1 className="m-0 text-[32px] leading-tight font-bold">{title}</h1>
      <p className="mt-2 text-muted">{t("soon")}</p>
    </main>
  );
}
