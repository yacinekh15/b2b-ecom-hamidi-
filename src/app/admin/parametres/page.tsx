import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth";
import { formatAmount } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { SettingsForm } from "@/components/admin/settings-form";

export default async function Page() {
  await requirePermission("settings.manage", "/admin/parametres");
  const [s, t] = await Promise.all([getSettings(), getTranslations("adminSettings")]);
  const amount = formatAmount(s.minOrderAmount);
  return (
    <>
      <div>
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <p className="m-0 mt-1 text-muted">{t("subtitle")}</p>
      </div>
      <SettingsForm
        logoUrl={s.logoUrl}
        initial={{
          // "5 000,00" → "5 000" (no useless decimals)
          minOrderAmount: amount.endsWith(",00") ? amount.slice(0, -3) : amount,
          companyName: s.companyName ?? "",
          companyPhone: s.companyPhone ?? "",
          companyAddress: s.companyAddress ?? "",
          companyLegal: s.companyLegal ?? "",
          receiptFooter: s.receiptFooter ?? "",
        }}
      />
    </>
  );
}
