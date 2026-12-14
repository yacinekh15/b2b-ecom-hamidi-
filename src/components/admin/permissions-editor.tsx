"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { setOverride, setRolePermission } from "@/app/actions/admin-permissions";
import { PERMISSIONS, ROLE_PERMISSIONS, permissionKey, type Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type RoleMap = Record<"client" | "worker", Partial<Record<Permission, boolean>>>;

/** Table of permissions × roles; each switch is saved at once. */
export function RoleTable({ initial }: { initial: RoleMap }) {
  const t = useTranslations("adminPermissions");
  const router = useRouter();
  const [map, setMap] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ key: Permission; text: string } | null>(null);

  async function toggle(role: "client" | "worker", key: Permission) {
    const next = !map[role][key];
    setBusy(`${role}:${key}`);
    setError(null);
    setMap((m) => ({ ...m, [role]: { ...m[role], [key]: next } }));
    const r = await setRolePermission(role, key, next);
    setBusy(null);
    if (!r.ok) {
      setMap((m) => ({ ...m, [role]: { ...m[role], [key]: !next } }));
      setError({ key, text: r.error });
    } else router.refresh(); // "Comme le rôle (…)" below follows the new value
  }

  return (
    <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
      <table className="w-full min-w-[640px] border-collapse">
        <thead>
          <tr className="border-b border-line bg-gray-50 text-[16px]">
            <th scope="col" className="px-4 py-3 text-start font-semibold">
              {t("cols.permission")}
            </th>
            <th scope="col" className="w-[130px] px-3 py-3 text-center font-semibold">
              {t("cols.client")}
            </th>
            <th scope="col" className="w-[130px] px-3 py-3 text-center font-semibold">
              {t("cols.worker")}
            </th>
            <th scope="col" className="w-[130px] px-3 py-3 text-center font-semibold">
              {t("cols.super")}
            </th>
          </tr>
        </thead>
        <tbody>
          {PERMISSIONS.map((key) => {
            const k = permissionKey(key);
            return (
              <tr key={key} className="border-b border-line last:border-0" data-permission={key}>
                <th scope="row" className="px-4 py-3 text-start font-normal">
                  <strong className="block">{t(`labels.${k}.label` as never)}</strong>
                  <span className="text-[15px] text-muted">{t(`labels.${k}.help` as never)}</span>
                  {error?.key === key ? (
                    <span role="alert" className="mt-1 block font-semibold text-[#991B1B]">
                      {error.text}
                    </span>
                  ) : null}
                </th>
                {(["client", "worker"] as const).map((role) => (
                  <td key={role} className="px-3 py-3 text-center">
                    {ROLE_PERMISSIONS[role].includes(key) ? (
                      <Switch
                        on={!!map[role][key]}
                        busy={busy === `${role}:${key}`}
                        label={t("switchLabel", {
                          permission: t(`labels.${k}.label` as never),
                          role: t(role === "client" ? "cols.client" : "cols.worker"),
                        })}
                        onWord={t("yes")}
                        offWord={t("no")}
                        onClick={() => toggle(role, key)}
                      />
                    ) : (
                      <span className="text-muted" aria-label={t("notApplicable")}>
                        —
                      </span>
                    )}
                  </td>
                ))}
                <td className="px-3 py-3 text-center font-semibold text-green-800">{t("always")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Switch({
  on,
  busy,
  label,
  onWord,
  offWord,
  onClick,
}: {
  on: boolean;
  busy: boolean;
  label: string;
  onWord: string;
  offWord: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      aria-busy={busy || undefined}
      onClick={onClick}
      className="inline-flex min-h-11 flex-col items-center gap-1 rounded-[10px] px-2 py-1 disabled:opacity-60"
    >
      <span
        aria-hidden
        className={cn(
          "relative inline-block h-8 w-14 rounded-full border-2 transition-colors",
          on ? "border-primary bg-primary" : "border-line-strong bg-gray-200",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-6 rounded-full bg-white shadow transition-all",
            on ? "start-[26px]" : "start-0.5",
          )}
        />
      </span>
      <span className={cn("text-[14px] font-semibold", on ? "text-primary" : "text-muted")} aria-hidden>
        {on ? onWord : offWord}
      </span>
    </button>
  );
}

export type WorkerChoice = { id: string; label: string };

/** "Exceptions pour un employé": pick a worker, then Comme le rôle / Autorisé / Refusé per permission. */
export function WorkerOverrides({
  workers,
  selected,
  roleMap,
  overrides,
}: {
  workers: WorkerChoice[];
  selected: string | null;
  roleMap: Partial<Record<Permission, boolean>>;
  overrides: Partial<Record<Permission, boolean>>;
}) {
  const t = useTranslations("adminPermissions");
  const router = useRouter();
  const [values, setValues] = useState(overrides);
  const [seen, setSeen] = useState(overrides);
  if (seen !== overrides) {
    setSeen(overrides);
    setValues(overrides);
  }
  const [msg, setMsg] = useState<{ key: Permission; text: string; ok: boolean } | null>(null);

  async function change(key: Permission, choice: "role" | "allow" | "deny") {
    if (!selected) return;
    const before = values;
    setValues((v) => {
      const n = { ...v };
      if (choice === "role") delete n[key];
      else n[key] = choice === "allow";
      return n;
    });
    setMsg(null);
    const r = await setOverride(selected, key, choice);
    if (!r.ok) {
      setValues(before);
      setMsg({ key, text: r.error, ok: false });
    } else setMsg({ key, text: t("savedShort"), ok: true });
  }

  return (
    <section
      className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5 md:p-6"
      aria-labelledby="ovr"
    >
      <h2 id="ovr" className="m-0 text-[22px] font-bold">
        {t("overridesTitle")}
      </h2>
      <p className="m-0 text-muted">{t("overridesHelp")}</p>
      {workers.length === 0 ? (
        <p className="m-0 text-muted">{t("noWorkers")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="ovr-w" className="font-semibold">
            {t("worker")}
          </label>
          <select
            id="ovr-w"
            value={selected ?? ""}
            onChange={(e) =>
              router.push(`/admin/permissions${e.target.value ? `?employe=${e.target.value}` : ""}`, {
                scroll: false,
              })
            }
            className="h-12 min-w-[240px] rounded-[10px] border-2 border-line-strong bg-surface px-3"
          >
            <option value="">{t("pickWorker")}</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {selected ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {ROLE_PERMISSIONS.worker.map((key) => {
            const k = permissionKey(key);
            const v = values[key];
            const value = v === undefined ? "role" : v ? "allow" : "deny";
            const roleWord = roleMap[key] ? t("yes") : t("no");
            return (
              <li
                key={key}
                data-override={key}
                className={cn(
                  "flex flex-wrap items-center gap-3 rounded-xl border p-3",
                  value === "role" ? "border-line" : "border-primary bg-primary-tint",
                )}
              >
                <div className="min-w-[200px] flex-1">
                  <strong className="block">{t(`labels.${k}.label` as never)}</strong>
                  <span className="text-[15px] text-muted">{t("roleSays", { value: roleWord })}</span>
                  {msg?.key === key ? (
                    <span
                      role={msg.ok ? "status" : "alert"}
                      className={cn("ms-2 text-[15px] font-semibold", msg.ok ? "text-green-800" : "text-[#991B1B]")}
                    >
                      {msg.text}
                    </span>
                  ) : null}
                </div>
                <select
                  value={value}
                  aria-label={t("overrideLabel", { permission: t(`labels.${k}.label` as never) })}
                  onChange={(e) => change(key, e.target.value as "role" | "allow" | "deny")}
                  className="h-12 rounded-[10px] border-2 border-line-strong bg-surface px-3 font-semibold"
                >
                  <option value="role">{t("asRole", { value: roleWord })}</option>
                  <option value="allow">{t("allow")}</option>
                  <option value="deny">{t("deny")}</option>
                </select>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
