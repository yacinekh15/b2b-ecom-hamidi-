import { getTranslations } from "next-intl/server";
import type { ShopSettings } from "@/lib/settings";

export async function SiteFooter({ settings }: { settings: ShopSettings }) {
  const t = await getTranslations("footer");
  const tc = await getTranslations("common");
  const phone = settings.companyPhone;
  return (
    <footer className="mt-6 bg-adminbar text-gray-200">
      <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-4 px-4 py-7 sm:px-6">
        <span className="font-bold text-white">{settings.companyName ?? tc("brandFallback")}</span>
        {phone ? (
          <span>
            {t.rich("help", {
              phone,
              strong: (c) => (
                <a href={`tel:${phone.replace(/\s/g, "")}`} className="num font-bold text-white hover:text-white">
                  {c}
                </a>
              ),
            })}
          </span>
        ) : null}
      </div>
    </footer>
  );
}
