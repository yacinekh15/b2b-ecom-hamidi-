import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("products.manage", "/admin/import");
  return (
    <>
      <h1 className="m-0 text-[30px] leading-tight font-bold">Import CSV</h1>
      <p className="m-0 text-muted">Cet écran arrive dans une prochaine étape.</p>
    </>
  );
}
