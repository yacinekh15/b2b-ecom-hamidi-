import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ShopSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

export async function Brand({ settings, className }: { settings: ShopSettings; className?: string }) {
  const t = await getTranslations("common");
  const name = settings.companyName ?? t("brandFallback");
  return (
    <Link
      href="/"
      className={cn("flex items-center gap-3 text-[22px] font-bold text-ink no-underline hover:text-ink", className)}
    >
      {settings.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- logo from Supabase Storage
        <img src={settings.logoUrl} alt="" className="h-11 w-auto max-w-40 object-contain" />
      ) : null}
      <span>{name}</span>
    </Link>
  );
}
