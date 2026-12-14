import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function VisitorBanner({ phone }: { phone: string | null }) {
  const t = await getTranslations("visitor");
  const th = await getTranslations("header");
  return (
    <div className="border-b border-primary-border bg-primary-tint-2">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-6">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#0B5CAD" strokeWidth="2" aria-hidden="true">
          <rect x="4" y="10" width="16" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
        <span className="flex-[1_1_400px]">
          {phone
            ? t.rich("banner", {
                phone,
                strong: (c) => (
                  <a href={`tel:${phone.replace(/\s/g, "")}`} className="num font-bold text-ink">
                    {c}
                  </a>
                ),
              })
            : t("bannerNoPhone")}
        </span>
        <Link href="/connexion" className="font-semibold">
          {th("login")}
        </Link>
      </div>
    </div>
  );
}
