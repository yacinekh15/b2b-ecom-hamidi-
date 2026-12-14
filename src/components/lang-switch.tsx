"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { setLocale } from "@/app/actions/locale";
import { cn } from "@/lib/utils";

export function LangSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations("lang");
  const router = useRouter();
  const [pending, start] = useTransition();
  const next = locale === "ar" ? "fr" : "ar";

  return (
    <button
      type="button"
      lang={next}
      aria-label={t("switchLabel")}
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setLocale(next);
          router.refresh();
        })
      }
      className={cn(
        "min-h-11 px-3 py-2.5 font-semibold text-primary hover:text-primary-hover",
        next === "ar" ? "font-arabic" : "font-sans",
        className,
      )}
    >
      {t("switchTo")}
      {pending ? "…" : ""}
    </button>
  );
}
