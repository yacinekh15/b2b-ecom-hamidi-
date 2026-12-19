import { getTranslations } from "next-intl/server";
import { getViewerForPage } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { CatalogView } from "@/components/catalog/catalog-view";
import { Landing } from "@/components/shop/landing";

export async function generateMetadata() {
  const [viewer, settings] = await Promise.all([getViewerForPage(), getSettings()]);
  if (viewer) return { title: (await getTranslations("catalog"))("title") };
  return { title: { absolute: settings.companyName ?? (await getTranslations("common"))("brandFallback") } };
}

/**
 * Signed-in users go straight to their quick-order catalogue.
 * Visitors see the landing page, unless they searched or filtered
 * (the header search and old links use /?q=…).
 */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [sp, viewer, settings] = await Promise.all([searchParams, getViewerForPage(), getSettings()]);
  const filtered = ["q", "cat", "tri", "page"].some((k) => sp[k] !== undefined);
  if (viewer || filtered) return <CatalogView sp={sp} basePath="/" />;
  return <Landing settings={settings} signedIn={false} />;
}
