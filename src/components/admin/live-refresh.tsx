"use client";

import { useTranslations } from "next-intl";
import { LiveRefresh as Base } from "@/components/notifications/live-refresh";

/** Orders screen: refreshes the list when a new order (or a client's cancellation) arrives. */
export function LiveRefresh() {
  const t = useTranslations("adminOrders");
  return <Base message={t("live")} />;
}
