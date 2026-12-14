import { getTranslations } from "next-intl/server";
import { can, requireViewer } from "@/lib/auth";
import { deliveryDayOptions } from "@/lib/delivery";
import { getSettings } from "@/lib/settings";
import { Alert } from "@/components/ui/alert";
import { CartView } from "./cart-view";

export default async function CartPage() {
  const [viewer, settings] = await Promise.all([requireViewer("/commande"), getSettings()]);
  const canOrder = can(viewer, "orders.create") || can(viewer, "orders.edit_own_pending");

  if (!canOrder) {
    const t = await getTranslations("catalog");
    return (
      <main className="mx-auto max-w-[1200px] px-3 py-6 pb-14 sm:px-6 sm:py-8">
        <Alert tone="warning">{t("noOrderRight")}</Alert>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1200px] px-3 py-6 pb-14 sm:px-6 sm:py-8">
      <CartView
        minOrder={settings.minOrderAmount}
        defaultAddress={viewer.address ?? ""}
        days={deliveryDayOptions().map((d) => d.value)}
        showPrices={can(viewer, "prices.view")}
        enforceMinimum={!viewer.isStaff}
      />
    </main>
  );
}
