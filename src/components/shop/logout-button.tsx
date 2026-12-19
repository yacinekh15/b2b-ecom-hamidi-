import { getTranslations } from "next-intl/server";
import { buttonClasses, type ButtonSize } from "@/components/ui/button";

/** Sign-out button (POST /deconnexion, which signs out and opens the login page). */
export async function LogoutButton({ size = "lg", className }: { size?: ButtonSize; className?: string }) {
  const t = await getTranslations("header");
  return (
    <form action="/deconnexion" method="post" className="contents">
      <button type="submit" className={buttonClasses("secondary", size, `text-ink hover:text-ink ${className ?? ""}`)}>
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
          className="rtl:-scale-x-100"
        >
          <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
          <path d="M10 17l-5-5 5-5" />
          <path d="M5 12h11" />
        </svg>
        {t("logout")}
      </button>
    </form>
  );
}
