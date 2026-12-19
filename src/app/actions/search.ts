"use server";

import { getLocale } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { getViewer } from "@/lib/auth";
import { getProductsByIds } from "@/lib/catalog";
import { didYouMean } from "@/lib/normalize";
import { createClient } from "@/lib/supabase/server";

export type Suggestion = {
  id: number;
  name: string;
  altName: string;
  sku: string | null;
  image: string | null;
  /** lowest price among formats, only for users allowed to see prices */
  fromPrice: number | null;
};

export async function searchSuggestions(query: string): Promise<{ items: Suggestion[]; hint: string | null }> {
  const q = String(query ?? "")
    .trim()
    .slice(0, 100);
  if (q.length < 2) return { items: [], hint: null };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_products", { p_query: q, p_limit: 6 });
  if (error || !data?.length) return { items: [], hint: null };

  const [viewer, locale] = await Promise.all([getViewer(), getLocale() as Promise<Locale>]);
  const products = await getProductsByIds(
    viewer,
    locale,
    data.map((r) => r.product_id),
  );
  const items = products.slice(0, 6).map((p) => {
    const prices = p.formats.map((f) => f.price).filter((x): x is number => x != null);
    return {
      id: p.id,
      name: p.name,
      altName: p.altName,
      sku: p.sku,
      image: p.thumbs[0] ?? null,
      fromPrice: prices.length ? Math.min(...prices) : null,
    };
  });
  const hint = didYouMean(
    q,
    products.flatMap((p) => [p.name, p.altName]),
  );
  return { items, hint: hint ? hint.toLocaleLowerCase("fr") : null };
}
