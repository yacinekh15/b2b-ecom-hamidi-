import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/auth";
import { BulkPhotos } from "@/components/admin/bulk-photos";
import { ImportWizard } from "@/components/admin/import-wizard";

export default async function ImportPage() {
  await requirePermission("products.manage", "/admin/import");
  const t = await getTranslations("adminImport");
  return (
    <>
      <div>
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <p className="m-0 mt-1 text-muted">{t("intro")}</p>
      </div>
      <ImportWizard />
      <BulkPhotos />
    </>
  );
}
