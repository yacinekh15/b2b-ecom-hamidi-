import { getTranslations } from "next-intl/server";
import { requireViewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { LogoutButton } from "@/components/shop/logout-button";
import { PasswordForm, ProfileForm } from "./account-forms";

export async function generateMetadata() {
  return { title: (await getTranslations("account"))("title") };
}

function Card({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-[14px] border border-line bg-surface p-5 sm:p-7">
      <h2 id={id} className="mt-0 mb-5 text-[23px] font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function AccountPage() {
  const viewer = await requireViewer("/mon-compte");
  const [t, tr, settings] = await Promise.all([getTranslations("account"), getTranslations("roles"), getSettings()]);
  const phone = settings.companyPhone;

  return (
    <main className="mx-auto flex max-w-[760px] flex-col gap-6 px-3 py-6 sm:px-6 md:py-8">
      <div>
        <h1 className="m-0 text-[28px] leading-tight font-bold md:text-[32px]">{t("title")}</h1>
        <p className="mt-1 mb-0 text-muted">{t("intro")}</p>
      </div>

      <Card id="account-info" title={t("infoTitle")}>
        <dl className="m-0 mb-6 grid gap-x-6 gap-y-3 rounded-[10px] bg-gray-50 p-4 sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">{t("username")}</dt>
          <dd className="m-0 font-semibold" dir="ltr" data-testid="account-username">
            <bdi>{viewer.username}</bdi>
          </dd>
          {viewer.companyName ? (
            <>
              <dt className="text-muted">{t("company")}</dt>
              <dd className="m-0 font-semibold">{viewer.companyName}</dd>
            </>
          ) : null}
          <dt className="text-muted">{t("role")}</dt>
          <dd className="m-0 font-semibold">{tr(viewer.role)}</dd>
        </dl>
        <p className="mt-0 mb-5 text-[16px] text-muted">
          {phone
            ? t.rich("fixedByUs", {
                phone,
                strong: (c) => (
                  <a href={`tel:${phone.replace(/\s/g, "")}`} className="num font-bold text-ink">
                    {c}
                  </a>
                ),
              })
            : t("fixedByUsNoPhone")}
        </p>
        <ProfileForm
          initial={{
            fullName: viewer.fullName ?? "",
            phone: viewer.phone ?? "",
            address: viewer.address ?? "",
            lang: viewer.preferredLang,
          }}
        />
      </Card>

      <Card id="account-password" title={t("passwordTitle")}>
        <PasswordForm />
      </Card>

      <Card id="account-logout" title={t("logoutTitle")}>
        <p className="mt-0 mb-5 text-gray-700">{t("logoutText")}</p>
        <LogoutButton size="xl" />
      </Card>
    </main>
  );
}
