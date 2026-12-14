import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { can, requireViewer, toClientViewer } from "@/lib/auth";
import { ViewerProvider } from "@/components/viewer-provider";
import { getSettings } from "@/lib/settings";
import { AdminNav, type AdminNavItem } from "@/components/admin/admin-nav";
import { LangSwitch } from "@/components/lang-switch";
import { NotificationBell } from "@/components/notifications/bell";
import { NotificationsProvider } from "@/components/notifications/provider";
import { pendingOrderCount } from "@/lib/admin-orders";
import { getNotifications } from "@/lib/notifications";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const viewer = await requireViewer("/admin");
  if (!viewer.isStaff) redirect("/acces-refuse");
  const canOrders = can(viewer, "orders.manage");
  const [settings, t, tr, tc, notes, pending] = await Promise.all([
    getSettings(),
    getTranslations("admin"),
    getTranslations("roles"),
    getTranslations("common"),
    getNotifications(viewer),
    canOrders ? pendingOrderCount() : Promise.resolve(0),
  ]);

  const items: AdminNavItem[] = [
    { href: "/admin/tableau-de-bord", key: "dashboard", allowed: can(viewer, "reports.view") },
    { href: "/admin/commandes", key: "orders", allowed: canOrders, badge: pending },
    { href: "/admin/produits", key: "products", allowed: can(viewer, "products.manage") },
    { href: "/admin/import", key: "import", allowed: can(viewer, "products.manage") },
    {
      href: "/admin/clients",
      key: "clients",
      allowed: can(viewer, "users.view") || can(viewer, "users.create_client") || can(viewer, "prices.clients"),
    },
    { href: "/admin/permissions", key: "permissions", allowed: viewer.isSuperAdmin, superOnly: true },
    { href: "/admin/parametres", key: "settings", allowed: can(viewer, "settings.manage"), superOnly: true },
  ];

  return (
    <ViewerProvider viewer={toClientViewer(viewer)}>
      <NotificationsProvider userId={viewer.id} staff initial={notes.items} initialUnread={notes.unread}>
        <div className="admin-root min-h-dvh">
          <header className="bg-adminbar text-white">
            <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="flex items-center gap-3 text-[20px] font-bold">
                {settings.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- logo from Supabase Storage
                  <img
                    src={settings.logoUrl}
                    alt=""
                    className="h-10 w-auto max-w-32 rounded bg-white object-contain p-1"
                  />
                ) : null}
                <span>
                  {settings.companyName ?? tc("brandFallback")}{" "}
                  <span className="font-normal text-gray-300">· {t("title")}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3.5">
                <NotificationBell />
                <LangSwitch className="text-white hover:text-gray-200" />
                <span className="text-gray-200">
                  {viewer.username}{" "}
                  <span className="rounded-xl bg-gray-700 px-2.5 py-0.5 text-[14px]">{tr(viewer.role)}</span>
                </span>
                <form action="/deconnexion" method="post">
                  <button
                    type="submit"
                    className="min-h-11 rounded-[10px] border-2 border-gray-600 bg-transparent px-3.5 font-semibold text-white hover:bg-white/10"
                  >
                    {(await getTranslations("header"))("logout")}
                  </button>
                </form>
              </div>
            </div>
          </header>
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-start gap-6 p-4 sm:p-6">
            <AdminNav items={items} />
            <main className="flex min-w-0 flex-[999_1_680px] flex-col gap-5">{children}</main>
          </div>
        </div>
      </NotificationsProvider>
    </ViewerProvider>
  );
}
