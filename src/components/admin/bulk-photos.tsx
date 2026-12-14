"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { addProductImages, productsBySku } from "@/app/actions/admin-products";
import { PHOTO_TYPES, removeUploaded, uploadProductPhoto } from "@/lib/photo-upload";
import { cn } from "@/lib/utils";

type Report = { added: number; products: number; unmatched: string[]; failed: string[] };

/**
 * "Photos en lot": files named by reference (JV-01L.jpg = main photo,
 * JV-01L-2.jpg = 2nd…). Matched to products by reference, case ignored.
 */
export function BulkPhotos() {
  const t = useTranslations("adminImport.photos");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  async function onFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setError(null);
    setReport(null);
    const unmatched: string[] = [];
    const failed: string[] = [];

    // "AB-2.jpg" may be reference "AB-2" or photo 2 of "AB": the whole name wins if it exists
    const parsed = files.map((f) => {
      const m = /^(.+)\.(jpe?g|png|webp)$/i.exec(f.name);
      if (!m || !PHOTO_TYPES.includes(f.type)) return { f, stem: null, base: null, n: 1 };
      const stem = m[1].trim();
      const s = /^(.+)-(\d{1,2})$/.exec(stem);
      return { f, stem, base: s ? s[1] : null, n: s ? Number(s[2]) : 1 };
    });
    const candidates = parsed.flatMap((p) => [p.stem, p.base].filter((v): v is string => !!v));
    setBusy(t("matching"));
    const found = await productsBySku(candidates);
    if (!found.ok) {
      setBusy(null);
      setError(found.error);
      return;
    }

    const byProduct = new Map<number, { f: File; position: number }[]>();
    for (const p of parsed) {
      const whole = p.stem ? found.map[p.stem.toLowerCase()] : undefined;
      const part = p.base ? found.map[p.base.toLowerCase()] : undefined;
      const id = whole ?? part;
      if (!id) {
        unmatched.push(p.f.name);
        continue;
      }
      const position = whole ? 0 : Math.max(0, p.n - 1);
      byProduct.set(id, [...(byProduct.get(id) ?? []), { f: p.f, position }]);
    }

    let added = 0;
    let done = 0;
    const total = [...byProduct.values()].reduce((a, l) => a + l.length, 0);
    for (const [productId, items] of byProduct) {
      const uploaded: { path: string; position: number }[] = [];
      for (const it of items) {
        done++;
        setBusy(t("uploading", { n: done, total }));
        try {
          uploaded.push({ path: await uploadProductPhoto(productId, it.f), position: it.position });
        } catch (e) {
          console.error(e);
          failed.push(it.f.name);
        }
      }
      if (!uploaded.length) continue;
      const r = await addProductImages(productId, uploaded);
      if (r.ok) added += uploaded.length;
      else {
        await removeUploaded(uploaded.map((u) => u.path)).catch(() => {});
        failed.push(...items.map((i) => i.f.name));
      }
    }
    setBusy(null);
    setReport({ added, products: byProduct.size, unmatched, failed });
  }

  return (
    <section
      className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5 md:p-6"
      aria-labelledby="bulk"
    >
      <h2 id="bulk" className="m-0 text-[22px] font-bold">
        {t("title")} <span className="text-[17px] font-normal text-muted">{t("optional")}</span>
      </h2>
      <p className="m-0">
        {t.rich("help", {
          b: (c) => (
            <strong>
              <bdi dir="ltr">{c}</bdi>
            </strong>
          ),
        })}
      </p>
      <label
        className={cn(
          "flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-primary bg-primary-tint p-5 text-center font-semibold text-primary",
          "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[#F59E0B]",
          busy && "pointer-events-none opacity-60",
        )}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void onFiles(e.dataTransfer.files);
        }}
      >
        <span aria-hidden className="text-[26px] leading-none">
          ↑
        </span>
        {t("drop")}
        <input
          type="file"
          multiple
          accept={PHOTO_TYPES.join(",")}
          className="sr-only"
          disabled={!!busy}
          onChange={(e) => {
            void onFiles(e.currentTarget.files);
            e.currentTarget.value = "";
          }}
        />
      </label>
      {busy ? (
        <p role="status" className="m-0 font-semibold text-primary">
          {busy}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-0 rounded-[10px] border border-red-300 bg-[#FEF2F2] px-4 py-3 text-[#991B1B]">
          {error}
        </p>
      ) : null}
      {report ? (
        <div role="status" className="flex flex-col gap-2">
          <p
            className={cn(
              "m-0 rounded-[10px] border px-4 py-3",
              report.added ? "border-green-300 bg-[#F0FDF4] text-green-900" : "border-line bg-gray-50",
            )}
          >
            {t("added", { count: report.added, products: report.products })}
          </p>
          {report.unmatched.length ? (
            <p className="m-0 rounded-[10px] border border-amber-300 bg-[#FEF3C7] px-4 py-3 text-[#92400E]">
              <strong>{t("unmatched", { count: report.unmatched.length })}</strong> {report.unmatched.join(", ")}
            </p>
          ) : null}
          {report.failed.length ? (
            <p className="m-0 rounded-[10px] border border-red-300 bg-[#FEF2F2] px-4 py-3 text-[#991B1B]">
              <strong>{t("failed", { count: report.failed.length })}</strong> {report.failed.join(", ")}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
