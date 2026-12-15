import Form from "next/form";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { requirePermission } from "@/lib/auth";
import { getCatalogPage, PAGE_SIZE } from "@/lib/catalog";
import { deliveryDayOptions } from "@/lib/delivery";
import { getSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Pagination } from "@/components/catalog/pagination";
import { QuickOrderList } from "@/components/catalog/quick-order-list";
import { ClientPicker, PhoneOrderBar } from "./phone-order";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PhoneOrderPage({ searchParams }: PageProps<"/admin/commandes/telephone">) {
  const [viewer, locale, sp] = await Promise.all([
    requirePermission("orders.manage", "/admin/commandes/telephone"),
    getLocale() as Promise<Locale>,
    searchParams,
  ]);
  const t = await getTranslations("phoneOrder");
  const tc = await getTranslations("catalog");
  const tsearch = await getTranslations("search");
  const th = await getTranslations("header");
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const clientId = UUID.test(one(sp.client)) ? one(sp.client) : null;

  const supabase = await createClient();
  const { data: client } = clientId
    ? await supabase
        .from("profiles")
        .select("id, company_name, full_name, username, address")
        .eq("id", clientId)
        .eq("role", "client")
        .eq("is_active", true)
        .maybeSingle()
    : { data: null };

  const header = (
    <div className="flex flex-col gap-1">
      <Link href="/admin/commandes" className="self-start py-1 font-semibold no-underline hover:underline">
        {t("back")}
      </Link>
      <h1 className="m-0 text-[30px] leading-tight font-bold">{t("title")}</h1>
      <p className="m-0 text-muted">{t("intro")}</p>
    </div>
  );

  if (!client) {
    return (
      <>
        {header}
        <ClientPicker />
      </>
    );
  }

  const name = client.company_name || client.full_name || client.username;
  const catRaw = one(sp.cat);
  const categoryId = /^\d+$/.test(catRaw) ? Number(catRaw) : null;
  const mine = catRaw === "deja";
  const q = one(sp.q).trim().slice(0, 100);
  const page = Math.max(1, Math.min(1000, Number(one(sp.page)) || 1));
  const [{ products, total, categories }, settings] = await Promise.all([
    getCatalogPage(viewer, locale, { categoryId, mine, q, sort: "nom", page, pricesFor: client.id }),
    getSettings(),
  ]);

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams({ client: client.id });
    const cur = { q: q || null, cat: catRaw || null, page: null as string | null, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return `/admin/commandes/telephone?${p}`;
  };
  const chips = [
    { key: "all", label: tc("all"), href: href({ cat: null }), active: !catRaw },
    { key: "deja", label: tc("mine"), href: href({ cat: "deja" }), active: mine },
    ...categories
      .filter((c) => c.parentId == null)
      .map((c) => ({
        key: String(c.id),
        label: c.name,
        href: href({ cat: String(c.id) }),
        active: categoryId === c.id,
      })),
  ];

  return (
    <>
      {header}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-2 border-primary bg-primary-tint px-4 py-3">
        <div>
          <div className="text-[15px] text-muted">{t("clientLabel")}</div>
          <strong className="text-[20px]" data-testid="phone-client">
            {name}
          </strong>{" "}
          <span className="text-muted">· {client.username}</span>
          <p className="m-0 text-[15px] text-muted">{t("pricesFor", { name })}</p>
        </div>
        <Link href="/admin/commandes/telephone" className="font-semibold">
          {t("change")}
        </Link>
      </div>

      <Form role="search" action="/admin/commandes/telephone" className="flex gap-2">
        <input type="hidden" name="client" value={client.id} />
        <label htmlFor="pq" className="sr-only">
          {tsearch("label")}
        </label>
        <input
          id="pq"
          name="q"
          type="search"
          defaultValue={q}
          placeholder={th("searchPlaceholder")}
          className="h-12 min-w-0 flex-1 rounded-[10px] border-2 border-line-strong bg-surface px-3.5"
        />
        <button type="submit" className="h-12 rounded-[10px] bg-primary px-4 font-semibold text-white">
          {tsearch("label")}
        </button>
      </Form>

      <nav aria-label={tc("categories")} className="flex gap-2 overflow-x-auto pb-1">
        {chips.map((c) => (
          <Link
            key={c.key}
            href={c.href}
            aria-current={c.active ? "page" : undefined}
            className={cn(
              "flex h-11 flex-none items-center rounded-3xl border-2 px-4 font-semibold whitespace-nowrap no-underline",
              c.active
                ? "border-ink bg-ink text-white hover:text-white"
                : "border-line bg-surface text-ink hover:border-gray-400 hover:text-ink",
            )}
          >
            {c.label}
          </Link>
        ))}
      </nav>

      {products.length ? (
        <QuickOrderList
          products={products}
          mode={{ showPrices: true, canOrder: true, visitor: false }}
          scope={`phone:${client.id}`}
        />
      ) : (
        <p className="m-0 rounded-xl bg-surface p-5 text-muted">{tc(mine ? "emptyMine" : "empty")}</p>
      )}
      <Pagination
        page={page}
        pages={Math.ceil(total / PAGE_SIZE)}
        hrefFor={(n) => href({ page: n > 1 ? String(n) : null })}
      />
      <PhoneOrderBar
        client={{ id: client.id, name, address: client.address ?? "" }}
        days={deliveryDayOptions().map((d) => d.value)}
        minOrder={settings.minOrderAmount}
      />
    </>
  );
}
