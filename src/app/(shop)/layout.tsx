import { getViewerForPage, toClientViewer } from "@/lib/auth";
import { ViewerProvider } from "@/components/viewer-provider";
import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/shop/site-header";
import { SiteFooter } from "@/components/shop/site-footer";
import { VisitorBanner } from "@/components/shop/visitor-banner";
import { EditingNotice } from "@/components/shop/editing-notice";

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const [viewer, settings] = await Promise.all([getViewerForPage(), getSettings()]);
  return (
    <ViewerProvider viewer={toClientViewer(viewer)}>
      <div className="shop-root flex min-h-dvh flex-col">
        <SiteHeader viewer={viewer} settings={settings} />
        {viewer ? <EditingNotice /> : <VisitorBanner phone={settings.companyPhone} />}
        <div className="flex-1">{children}</div>
        <SiteFooter settings={settings} viewer={viewer} />
      </div>
    </ViewerProvider>
  );
}
