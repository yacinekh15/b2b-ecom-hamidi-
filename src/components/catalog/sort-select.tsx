"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

export function SortSelect({
  value,
  allowPopular,
  basePath,
}: {
  value: string;
  allowPopular: boolean;
  basePath: string;
}) {
  const t = useTranslations("catalog");
  const router = useRouter();
  const params = useSearchParams();
  return (
    <div className="flex items-center gap-2.5">
      <label htmlFor="sort" className="text-muted">
        {t("sortBy")}
      </label>
      <select
        id="sort"
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          next.set("tri", e.target.value);
          next.delete("page");
          router.push(`${basePath}?${next.toString()}`);
        }}
        className="h-12 rounded-[10px] border-2 border-line-strong bg-surface px-3"
      >
        <option value="nom">{t("sortName")}</option>
        <option value="ref">{t("sortRef")}</option>
        {allowPopular ? <option value="populaires">{t("sortPopular")}</option> : null}
      </select>
    </div>
  );
}
