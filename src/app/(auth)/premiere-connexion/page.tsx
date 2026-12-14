import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getViewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { safeNext } from "@/lib/safe-next";
import { FirstLoginForm } from "./first-login-form";

export async function generateMetadata() {
  return { title: (await getTranslations("firstLogin"))("new") };
}

export default async function FirstLoginPage({ searchParams }: PageProps<"/premiere-connexion">) {
  const next = safeNext((await searchParams).suivant);
  const viewer = await getViewer();
  if (!viewer) redirect("/connexion?suivant=/premiere-connexion");
  if (!viewer.isActive) redirect("/deconnexion?raison=inactif");
  if (!viewer.mustChangePassword) redirect(next ?? (viewer.isStaff ? "/admin" : "/"));

  const [settings, t] = await Promise.all([getSettings(), getTranslations("firstLogin")]);
  const phone = settings.companyPhone;
  const note = phone
    ? t.rich("note", {
        phone,
        strong: (c) => (
          <a href={`tel:${phone.replace(/\s/g, "")}`} className="num font-bold text-ink">
            {c}
          </a>
        ),
      })
    : t("noteNoPhone");

  return <FirstLoginForm name={viewer.companyName ?? viewer.fullName ?? viewer.username} next={next} note={note} />;
}
