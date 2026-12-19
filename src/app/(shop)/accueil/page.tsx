import { getTranslations } from "next-intl/server";
import { getViewerForPage } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { Landing } from "@/components/shop/landing";

export async function generateMetadata() {
  return { title: (await getTranslations("header"))("home") };
}

/** The landing page, reachable by everyone (signed-in users get the catalogue on "/"). */
export default async function AccueilPage() {
  const [viewer, settings] = await Promise.all([getViewerForPage(), getSettings()]);
  return <Landing settings={settings} signedIn={!!viewer} />;
}
