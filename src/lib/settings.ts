import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/env";

export type ShopSettings = {
  minOrderAmount: number;
  companyName: string | null;
  companyAddress: string | null;
  companyPhone: string | null;
  companyLegal: string | null;
  receiptFooter: string | null;
  logoPath: string | null;
  logoUrl: string | null;
};

/** app_settings is a single public row (no prices in it). */
export const getSettings = cache(async (): Promise<ShopSettings> => {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("*").maybeSingle();
  return {
    minOrderAmount: Number(data?.min_order_amount ?? 0),
    companyName: data?.company_name ?? null,
    companyAddress: data?.company_address ?? null,
    companyPhone: data?.company_phone ?? null,
    companyLegal: data?.company_legal ?? null,
    receiptFooter: data?.receipt_footer ?? null,
    logoPath: data?.logo_path ?? null,
    logoUrl: data?.logo_path ? publicStorageUrl("branding", data.logo_path) : null,
  };
});
