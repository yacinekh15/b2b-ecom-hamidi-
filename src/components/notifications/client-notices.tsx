"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useNotifications } from "./provider";
import { LiveRefresh } from "./live-refresh";

/** "Mes commandes": unread status changes, with "J'ai compris". Refreshes the page live. */
export function ClientNotices() {
  const t = useTranslations("notifications");
  const ctx = useNotifications();
  if (!ctx) return null;
  const unread = ctx.items.filter((n) => !n.readAt);
  return (
    <>
      <LiveRefresh />
      {unread.length ? (
        <div
          role="status"
          className="mb-6 flex flex-col gap-2 rounded-[14px] border border-primary-border bg-primary-tint px-5 py-4"
        >
          <strong className="text-[19px]">{t("clientTitle")}</strong>
          <ul className="m-0 flex flex-col gap-1 ps-5">
            {unread.map((n) => (
              <li key={n.id}>
                <Link href={ctx.href(n)} onClick={() => void ctx.markRead([n.id])} className="font-semibold">
                  {ctx.text(n)}
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => ctx.markRead(unread.map((n) => n.id))}
            className="min-h-11 self-start rounded-[10px] border-2 border-primary bg-surface px-4 font-semibold text-primary hover:bg-primary-tint-2"
          >
            {t("clientMarkRead")}
          </button>
        </div>
      ) : null}
    </>
  );
}
