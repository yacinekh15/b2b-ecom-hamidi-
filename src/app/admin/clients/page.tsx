import Form from "next/form";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { can, requirePermission } from "@/lib/auth";
import {
  USERS_PAGE_SIZE,
  getUserDetail,
  listUsers,
  userCounts,
  type StatusFilter,
  type UserTab,
} from "@/lib/admin-users";
import { formatDate, formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buttonClasses } from "@/components/ui/button";
import { Pagination } from "@/components/catalog/pagination";
import { ManagePanel } from "@/components/admin/users/manage-panel";
import { NewAccount } from "@/components/admin/users/new-account";

export default async function ClientsPage({ searchParams }: PageProps<"/admin/clients">) {
  const [viewer, locale, sp] = await Promise.all([
    requirePermission("users.view", "/admin/clients"),
    getLocale() as Promise<Locale>,
    searchParams,
  ]);
  const t = await getTranslations("adminUsers");
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

  const tab: UserTab = one(sp.onglet) === "employes" && viewer.isSuperAdmin ? "employes" : "clients";
  const q = one(sp.q).slice(0, 60);
  const status = (["actifs", "inactifs"].includes(one(sp.statut)) ? one(sp.statut) : "") as StatusFilter;
  const page = Math.max(1, Math.min(10_000, parseInt(one(sp.page), 10) || 1));
  const manageId = one(sp.gerer);

  const [{ rows, total }, counts, selected] = await Promise.all([
    listUsers(viewer, { tab, q, status, page }),
    userCounts(viewer),
    /^[0-9a-f-]{36}$/.test(manageId) ? getUserDetail(viewer, locale, manageId) : Promise.resolve(null),
  ]);
  const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));

  const href = (p: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const merged = {
      onglet: tab === "clients" ? undefined : tab,
      q: q || undefined,
      statut: status || undefined,
      ...p,
    };
    for (const [k, v] of Object.entries(merged))
      if (v !== undefined && v !== "" && !(k === "page" && String(v) === "1")) params.set(k, String(v));
    const s = params.toString();
    return `/admin/clients${s ? `?${s}` : ""}`;
  };

  const canCreate = tab === "clients" ? can(viewer, "users.create_client") : viewer.isSuperAdmin;
  const selectedRole = selected?.role;
  const canManageSelected = selectedRole === "worker" ? viewer.isSuperAdmin : can(viewer, "users.create_client");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
      </div>

      <nav aria-label={t("tabsLabel")} className="flex flex-wrap gap-2">
        {(["clients", "employes"] as const)
          .filter((k) => k === "clients" || viewer.isSuperAdmin)
          .map((k) => (
            <Link
              key={k}
              href={k === "clients" ? "/admin/clients" : "/admin/clients?onglet=employes"}
              aria-current={tab === k ? "page" : undefined}
              className={cn(
                "inline-flex min-h-12 items-center rounded-full border-2 px-5 font-semibold no-underline",
                tab === k
                  ? "border-ink bg-ink text-white hover:text-white"
                  : "border-line bg-surface text-ink hover:text-ink",
              )}
            >
              {t(`tabs.${k}`, { n: formatInt(counts[k]) })}
              {k === "employes" ? (
                <span className="ms-1 text-[14px] font-normal opacity-80">· {t("superOnly")}</span>
              ) : null}
            </Link>
          ))}
      </nav>

      {canCreate ? <NewAccount key={tab} role={tab === "clients" ? "client" : "worker"} /> : null}

      <Form role="search" action="/admin/clients" className="flex flex-wrap gap-3">
        {tab !== "clients" ? <input type="hidden" name="onglet" value={tab} /> : null}
        <label htmlFor="uq" className="sr-only">
          {t("search")}
        </label>
        <input
          id="uq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder={t("searchPlaceholder")}
          className="h-12 min-w-[220px] flex-1 rounded-[10px] border-2 border-line-strong bg-surface px-3.5"
        />
        <label htmlFor="us" className="sr-only">
          {t("status")}
        </label>
        <select
          id="us"
          name="statut"
          defaultValue={status}
          className="h-12 rounded-[10px] border-2 border-line-strong bg-surface px-3"
        >
          <option value="">{t("statusAll")}</option>
          <option value="actifs">{t("statusActive")}</option>
          <option value="inactifs">{t("statusInactive")}</option>
        </select>
        <button type="submit" className={buttonClasses("primary", "md", "h-12")}>
          {t("search")}
        </button>
      </Form>

      {rows.length === 0 ? (
        <p className="m-0 rounded-[14px] border border-line bg-surface p-6 text-center text-muted">
          {q || status ? t("emptyFiltered") : tab === "clients" ? t("emptyClients") : t("emptyWorkers")}
        </p>
      ) : (
        <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
          <div
            className="hidden gap-3 border-b border-line bg-gray-50 px-4 py-3 text-[15px] font-semibold text-muted md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_110px_100px]"
            aria-hidden
          >
            <span>{tab === "clients" ? t("cols.client") : t("cols.worker")}</span>
            <span>{t("cols.phone")}</span>
            <span>{tab === "clients" ? t("cols.lastOrder") : ""}</span>
            <span>{tab === "clients" ? t("cols.discount") : ""}</span>
            <span>{t("cols.status")}</span>
            <span />
          </div>
          <ul className="m-0 list-none p-0">
            {rows.map((u) => (
              <li
                key={u.id}
                data-user={u.username}
                className={cn(
                  "grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_110px_100px]",
                  manageId === u.id && "bg-primary-tint",
                )}
              >
                <div className="min-w-0">
                  <strong className="block truncate">{u.name}</strong>
                  <span className="font-mono text-[14px] text-muted" dir="ltr">
                    {u.username}
                  </span>
                  {u.contact && u.contact !== u.name ? (
                    <span className="text-[14px] text-muted"> · {u.contact}</span>
                  ) : null}
                </div>
                <div className="text-[16px] max-md:col-start-1" dir="ltr">
                  {u.phone ? (
                    <a href={`tel:${u.phone.replace(/[^\d+]/g, "")}`} className="num">
                      <bdi>{u.phone}</bdi>
                    </a>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </div>
                <div className="text-[15px] max-md:col-start-1 max-md:text-muted">
                  {tab === "clients" ? (
                    u.lastOrder ? (
                      <>
                        <span className="md:hidden">{t("cols.lastOrder")} : </span>
                        {formatDate(u.lastOrder, locale, { day: "numeric", month: "short", year: "numeric" })}
                      </>
                    ) : can(viewer, "orders.manage") ? (
                      <span className="text-muted">{t("noOrder")}</span>
                    ) : null
                  ) : null}
                </div>
                <div className="num text-[15px] max-md:col-start-1">
                  {tab === "clients" && u.discount > 0 ? (
                    <span className="rounded-full bg-primary-tint px-2.5 py-0.5 font-semibold text-primary">
                      −{String(u.discount).replace(".", ",")} %
                    </span>
                  ) : null}
                </div>
                <span
                  className={cn(
                    "justify-self-start rounded-full px-3 py-1 text-[15px] font-semibold max-md:col-start-1",
                    u.isActive ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#E5E7EB] text-[#374151]",
                  )}
                >
                  {u.isActive ? t("active") : t("inactive")}
                </span>
                <Link
                  href={`${href({ page: page > 1 ? page : undefined, gerer: u.id })}#gerer`}
                  scroll={false}
                  aria-label={t("manageLabel", { name: u.name })}
                  className={buttonClasses(
                    "secondary",
                    "sm",
                    "border-primary text-primary hover:text-primary max-md:col-start-2 max-md:row-start-1",
                  )}
                >
                  {t("manageButton")}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Pagination page={page} pages={pages} hrefFor={(n) => href({ page: n })} />

      {selected ? (
        <ManagePanel
          user={selected}
          canManage={canManageSelected}
          canPrices={can(viewer, "prices.clients")}
          closeHref={href({ page: page > 1 ? page : undefined })}
        />
      ) : null}
    </>
  );
}
