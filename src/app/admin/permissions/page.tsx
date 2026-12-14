import { requireSuperAdmin } from "@/lib/auth";

export default async function Page() {
  await requireSuperAdmin("/admin/permissions");
  return (
    <>
      <h1 className="m-0 text-[30px] leading-tight font-bold">Permissions</h1>
      <p className="m-0 text-muted">Cet écran arrive dans une prochaine étape.</p>
    </>
  );
}
