import { getSettings } from "@/lib/settings";
import { Brand } from "@/components/shop/brand";
import { LangSwitch } from "@/components/lang-switch";

/** Login and first-login pages: brand + language only (Login.dc.html). */
export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const settings = await getSettings();
  return (
    <div className="shop-root flex min-h-dvh flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Brand settings={settings} />
          <LangSwitch />
        </div>
      </header>
      <main className="flex flex-1 justify-center px-4 py-10 sm:px-6 sm:py-14">{children}</main>
    </div>
  );
}
