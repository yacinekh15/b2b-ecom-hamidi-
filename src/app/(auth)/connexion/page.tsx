import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getViewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { safeNext } from "@/lib/safe-next";
import { Alert } from "@/components/ui/alert";
import { LoginForm } from "./login-form";

export async function generateMetadata() {
  return { title: (await getTranslations("login"))("title") };
}

export default async function LoginPage({ searchParams }: PageProps<"/connexion">) {
  const sp = await searchParams;
  const next = safeNext(sp.suivant);
  const viewer = await getViewer();
  if (viewer?.isActive) {
    redirect(viewer.mustChangePassword ? "/premiere-connexion" : (next ?? (viewer.isStaff ? "/admin" : "/")));
  }
  const [settings, t] = await Promise.all([getSettings(), getTranslations("login")]);
  const phone = settings.companyPhone;

  return (
    <div className="flex w-full max-w-[480px] flex-col gap-5">
      {sp.raison === "inactif" ? <Alert tone="error">{t("inactiveNotice")}</Alert> : null}
      <LoginForm next={next} />
      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-5 py-[18px]">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#0B5CAD"
          strokeWidth="2"
          aria-hidden="true"
          className="mt-0.5 flex-none"
        >
          <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
        </svg>
        <span>
          {phone
            ? t.rich("help", {
                phone,
                strong: (c) => (
                  <a href={`tel:${phone.replace(/\s/g, "")}`} className="num font-bold text-ink">
                    {c}
                  </a>
                ),
              })
            : t("helpNoPhone")}
        </span>
      </div>
      <Link href="/catalogue" className="p-2.5 text-center font-semibold">
        {t("browse")}
      </Link>
    </div>
  );
}
