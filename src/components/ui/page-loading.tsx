import { getTranslations } from "next-intl/server";

/**
 * Shown at once when a link is clicked, while the server prepares the next
 * page (loading.tsx). Without it the screen stays still until the page is
 * ready, which feels like the button did nothing.
 */
export async function PageLoading({ variant = "list" }: { variant?: "list" | "admin" }) {
  const t = await getTranslations("common");
  const block = "rounded-[14px] bg-gray-200 motion-safe:animate-pulse";
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p role="status" className="m-0 flex items-center gap-2.5 font-semibold text-gray-700">
        <span
          aria-hidden="true"
          className="inline-block size-5 rounded-full border-[3px] border-gray-300 border-t-primary motion-safe:animate-spin"
        />
        {t("loadingPage")}
      </p>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <div className={`${block} h-9 w-56`} />
        {variant === "admin" ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
            <div className={`${block} h-24`} />
            <div className={`${block} h-24`} />
            <div className={`${block} h-24`} />
          </div>
        ) : null}
        <div className={`${block} h-20`} />
        <div className={`${block} h-20`} />
        <div className={`${block} h-20`} />
      </div>
    </div>
  );
}
