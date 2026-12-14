import { requirePermission } from "@/lib/auth";

export default async function Page() {
  await requirePermission("users.view", "/admin/clients");
  return (
    <>
      <h1 className="m-0 text-[30px] leading-tight font-bold">Clients et employés</h1>
      <p className="m-0 text-muted">Cet écran arrive dans une prochaine étape.</p>
    </>
  );
}
