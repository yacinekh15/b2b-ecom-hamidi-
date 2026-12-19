import { getTranslations } from "next-intl/server";
import { CatalogView } from "@/components/catalog/catalog-view";

export async function generateMetadata() {
  return { title: (await getTranslations("catalog"))("title") };
}

export default async function CataloguePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <CatalogView sp={await searchParams} basePath="/catalogue" />;
}
