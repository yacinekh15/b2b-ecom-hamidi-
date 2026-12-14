import { getTranslations } from "next-intl/server";
import { requireSuperAdmin } from "@/lib/auth";
import { PERMISSIONS, type Permission } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { RoleTable, WorkerOverrides } from "@/components/admin/permissions-editor";

export default async function PermissionsPage({ searchParams }: PageProps<"/admin/permissions">) {
  const [, sp] = await Promise.all([requireSuperAdmin("/admin/permissions"), searchParams]);
  const t = await getTranslations("adminPermissions");
  const supabase = await createClient();
  const wanted = typeof sp.employe === "string" && /^[0-9a-f-]{36}$/.test(sp.employe) ? sp.employe : null;

  const [{ data: rp }, { data: workers }, { data: ov }] = await Promise.all([
    supabase.from("role_permissions").select("role, permission_key, allowed"),
    supabase
      .from("profiles")
      .select("id, username, full_name, is_active")
      .eq("role", "worker")
      .order("is_active", { ascending: false })
      .order("username"),
    wanted
      ? supabase.from("user_permission_overrides").select("permission_key, allowed").eq("user_id", wanted)
      : Promise.resolve({ data: [] as { permission_key: string; allowed: boolean }[] }),
  ]);

  const isPerm = (k: string): k is Permission => (PERMISSIONS as readonly string[]).includes(k);
  const roleMap = { client: {}, worker: {} } as Record<"client" | "worker", Partial<Record<Permission, boolean>>>;
  for (const r of rp ?? []) {
    if ((r.role === "client" || r.role === "worker") && isPerm(r.permission_key)) {
      roleMap[r.role][r.permission_key] = r.allowed;
    }
  }
  const overrides: Partial<Record<Permission, boolean>> = {};
  for (const o of ov ?? []) if (isPerm(o.permission_key)) overrides[o.permission_key] = o.allowed;
  const selected = wanted && (workers ?? []).some((w) => w.id === wanted) ? wanted : null;

  return (
    <>
      <div>
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
        <p className="m-0 mt-1 text-muted">{t("intro")}</p>
      </div>
      <RoleTable initial={roleMap} />
      <WorkerOverrides
        key={selected ?? "none"}
        workers={(workers ?? []).map((w) => ({
          id: w.id,
          label: `${w.username}${w.full_name ? ` — ${w.full_name}` : ""}${w.is_active ? "" : ` (${t("inactive")})`}`,
        }))}
        selected={selected}
        roleMap={roleMap.worker}
        overrides={overrides}
      />
    </>
  );
}
