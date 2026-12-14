import { getViewerForPage, toClientViewer } from "@/lib/auth";
import { ViewerProvider } from "@/components/viewer-provider";
import { getSettings } from "@/lib/settings";
import { SiteHeader } from "@/components/shop/site-header";
import { SiteFooter } from "@/components/shop/site-footer";
import { VisitorBanner } from "@/components/shop/visitor-banner";
import { EditingNotice } from "@/components/shop/editing-notice";
import { NotificationsProvider } from "@/components/notifications/provider";
import { getNotifications } from "@/lib/notifications";

export default async function ShopLayout({ children }: LayoutProps<"/">) {
  const [viewer, settings] = await Promise.all([getViewerForPage(), getSettings()]);
  const notes = viewer ? await getNotifications(viewer) : null;
  const page = (
    <div className="shop-root flex min-h-dvh flex-col">
      <SiteHeader viewer={viewer} settings={settings} />
      {viewer ? <EditingNotice /> : <VisitorBanner phone={settings.companyPhone} />}
      <div className="flex-1">{children}</div>
      <SiteFooter settings={settings} viewer={viewer} />
    </div>
  );
  return (
    <ViewerProvider viewer={toClientViewer(viewer)}>
      {viewer && notes ? (
        <NotificationsProvider
          userId={viewer.id}
          staff={viewer.isStaff}
          initial={notes.items}
          initialUnread={notes.unread}
        >
          {page}
        </NotificationsProvider>
      ) : (
        page
      )}
    </ViewerProvider>
  );
}
