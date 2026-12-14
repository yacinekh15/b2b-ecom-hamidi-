import { getTranslations } from "next-intl/server";
import type { Viewer } from "@/lib/auth";
import type { ShopSettings } from "@/lib/settings";

export async function SiteFooter({ settings, viewer }: { settings: ShopSettings; viewer: Viewer | null }) {
  const t = await getTranslations("footer");
  const tc = await getTranslations("common");
  const th = await getTranslations("header");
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
        {viewer ? (
          <form
            action="/deconnexion"
            method="post"
            className="flex w-full flex-wrap items-center gap-x-3 border-t border-gray-700 pt-4 text-gray-300"
          >
            <span>{th("connectedAs", { name: viewer.username })}</span>
            <button type="submit" className="min-h-11 font-semibold text-white underline underline-offset-2">
              {th("logout")}
            </button>
          </form>
        ) : null}
      </div>
    </footer>
  );
}
