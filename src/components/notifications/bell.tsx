"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useNotifications } from "./provider";

/** Bell with unread badge and a dropdown list (admin top bar). */
export function NotificationBell() {
  const t = useTranslations("notifications");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ctx = useNotifications();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!ctx) return null;
  const { items, unread, markRead, text, href } = ctx;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-label={t("bell", { count: unread })}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="relative flex size-11 items-center justify-center rounded-[10px] border-2 border-gray-600 text-white hover:bg-white/10"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 ? (
          <span
            className="num absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-badge px-1 text-[13px] font-bold text-white rtl:right-auto rtl:-left-2"
            aria-hidden="true"
            data-testid="bell-count"
          >
            {unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          id={panelId}
          className="absolute end-0 top-full z-40 mt-2 w-[min(400px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <strong>{t("title")}</strong>
            {unread > 0 ? (
              <button
                type="button"
                onClick={() => markRead()}
                className="min-h-10 px-1 font-semibold text-primary underline"
              >
                {t("markAll")}
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="m-0 px-4 py-4 text-muted">{t("empty")}</p>
          ) : (
            <ul className="m-0 max-h-[60vh] list-none overflow-y-auto p-0">
              {items.map((n) => (
                <li key={n.id} className="border-b border-gray-200 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (!n.readAt) void markRead([n.id]);
                      router.push(href(n));
                    }}
                    className={cn(
                      "flex w-full flex-col items-start gap-0.5 px-4 py-3 text-start hover:bg-gray-50",
                      !n.readAt && "bg-primary-tint",
                    )}
                  >
                    <span className={cn(!n.readAt && "font-bold")}>
                      {text(n)}
                      {!n.readAt ? <span className="sr-only"> ({t("unread")})</span> : null}
                    </span>
                    <span className="text-[14px] text-muted">{formatDateTime(n.createdAt, locale)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
