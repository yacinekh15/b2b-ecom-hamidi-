"use client";

import { useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { useTranslations } from "next-intl";
import { runImport, type ImportResult, type ImportRow } from "@/app/actions/admin-products";
import { CSV_COLUMNS, MAX_IMPORT_ROWS, type CsvColumn } from "@/lib/import-format";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, buttonClasses } from "@/components/ui/button";

type Parsed = { name: string; rows: ImportRow[]; delimiter: string };

const REQUIRED: CsvColumn[] = ["reference", "format_fr", "contient", "prix"];
const card = "flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5 md:p-6";

/**
 * CSV import: the browser reads the file (Papa Parse), the database checks
 * every line (dry run, nothing saved), then imports on confirmation.
 */
export function ImportWizard() {
  const t = useTranslations("adminImport");
  const [file, setFile] = useState<Parsed | null>(null);
  const [hideMissing, setHideMissing] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [inputKey, setInputKey] = useState(0);

  async function check(parsed: Parsed, hide: boolean) {
    setChecking(true);
    setResult(null);
    setError(null);
    const r = await runImport(parsed.rows, { dryRun: true, hideMissing: hide });
    setChecking(false);
    if (!r.ok) setError(r.error);
    else setResult(r.result);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    setDone(null);
    setResult(null);
    setError(null);
    setFile(null);
    if (f.size > 10 * 1024 * 1024) {
      setError(t("errors.tooBig"));
      return;
    }
    const text = await f.text();
    if (text.includes("�")) {
      setError(t("errors.encoding"));
      return;
    }
    const out = Papa.parse<string[]>(text.replace(/^﻿/, ""), {
      delimitersToGuess: [";", ",", "\t"],
      skipEmptyLines: false,
    });
    const [header = [], ...lines] = out.data;
    const cols = header.map((h) => h.replace(/^﻿/, "").trim().toLowerCase());
    const missing = REQUIRED.filter((c) => !cols.includes(c));
    if (missing.length) {
      setError(t("errors.columns", { columns: missing.join(", ") }));
      return;
    }
    const rows: ImportRow[] = [];
    lines.forEach((cells, i) => {
      if (cells.every((c) => !c.trim())) return; // empty line
      const row: ImportRow = { line: i + 2 };
      cols.forEach((c, k) => {
        if ((CSV_COLUMNS as readonly string[]).includes(c) && cells[k] !== undefined) row[c as CsvColumn] = cells[k];
      });
      rows.push(row);
    });
    if (rows.length === 0) {
      setError(t("errors.empty"));
      return;
    }
    if (rows.length > MAX_IMPORT_ROWS) {
      setError(t("errors.tooMany"));
      return;
    }
    const parsed = { name: f.name, rows, delimiter: out.meta.delimiter };
    setFile(parsed);
    await check(parsed, hideMissing);
  }

  async function onImport() {
    if (!file) return;
    setImporting(true);
    setError(null);
    const r = await runImport(file.rows, { dryRun: false, hideMissing });
    setImporting(false);
    if (!r.ok) return setError(r.error);
    if (!r.result.ok) {
      setResult(r.result);
      return;
    }
    setDone(r.result);
    setResult(null);
    setFile(null);
    setInputKey((k) => k + 1);
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError(null);
    setInputKey((k) => k + 1);
  }

  const products = result ? result.productsCreated + result.productsUpdated : 0;
  const ready = !!result && result.ok && !checking;

  return (
    <>
      {/* 1. Préparer le fichier */}
      <section className={card} aria-labelledby="imp1">
        <h2 id="imp1" className="m-0 text-[22px] font-bold">
          {t("s1")}
        </h2>
        <div className="flex flex-wrap gap-3">
          <a
            href="/modele_import_produits.csv"
            download
            className={buttonClasses("primary", "md", "text-white hover:text-white")}
          >
            {t("template")}
          </a>
          <a href="/admin/import/catalogue" className={buttonClasses("secondary", "md", "text-ink hover:text-ink")}>
            {t("export")}
          </a>
        </div>
        <ul className="m-0 flex list-disc flex-col gap-1.5 ps-5">
          {(["r1", "r2", "r3", "r4"] as const).map((k) => (
            <li key={k}>{t.rich(`rules.${k}`, { b: (c) => <strong>{c}</strong> })}</li>
          ))}
        </ul>
      </section>

      {/* 2. Choisir le fichier */}
      <section className={card} aria-labelledby="imp2">
        <h2 id="imp2" className="m-0 text-[22px] font-bold">
          {t("s2")}
        </h2>
        <label
          className={cn(
            "flex cursor-pointer flex-wrap items-center gap-4 rounded-xl border-2 border-dashed border-line-strong bg-gray-50 p-5",
            "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[#F59E0B]",
          )}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void onFile(e.dataTransfer.files[0]);
          }}
        >
          <span className="min-w-0 flex-1">
            {file ? (
              <>
                <strong className="block break-all">{file.name}</strong>
                <span className="text-muted">
                  {t("fileInfo", {
                    count: file.rows.length,
                    n: formatInt(file.rows.length),
                    sep: file.delimiter === "\t" ? t("tab") : file.delimiter,
                  })}
                </span>
              </>
            ) : (
              <>
                <strong className="block">{t("choose")}</strong>
                <span className="text-muted">{t("chooseHint")}</span>
              </>
            )}
          </span>
          <span className={buttonClasses("secondary", "md", "border-primary text-primary")}>
            {file ? t("change") : t("pick")}
          </span>
          <input
            key={inputKey}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label={t("fileLabel")}
            onChange={(e) => void onFile(e.currentTarget.files?.[0])}
          />
        </label>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={hideMissing}
            onChange={(e) => {
              setHideMissing(e.target.checked);
              if (file) void check(file, e.target.checked);
            }}
            className="mt-1 size-6 shrink-0 accent-primary"
          />
          <span>
            <strong>{t("hideMissing")}</strong>
            <span className="block text-[15px] text-muted">{t("hideMissingHint")}</span>
          </span>
        </label>
      </section>

      {error ? (
        <p role="alert" className="m-0 rounded-[14px] border border-red-300 bg-[#FEF2F2] px-5 py-4 text-[#991B1B]">
          {error}
        </p>
      ) : null}

      {done ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-[14px] border border-green-300 bg-[#F0FDF4] px-5 py-4 text-green-900"
        >
          <strong className="text-[19px]">{t("doneTitle")}</strong>
          <span>
            {t("doneText", {
              created: done.productsCreated,
              updated: done.productsUpdated,
              formats: done.formatsCreated + done.formatsUpdated,
            })}
            {done.categoriesCreated ? ` ${t("doneCategories", { count: done.categoriesCreated })}` : ""}
            {done.formatsHidden ? ` ${t("doneHidden", { count: done.formatsHidden })}` : ""}
          </span>
          <Link href="/admin/produits" className="self-start font-semibold">
            {t("seeProducts")}
          </Link>
        </div>
      ) : null}

      {/* 3. Vérification */}
      {file ? (
        <section className={card} aria-labelledby="imp3" aria-busy={checking}>
          <h2 id="imp3" className="m-0 text-[22px] font-bold">
            {t("s3")}
          </h2>
          {checking ? <p className="m-0 font-semibold text-primary">{t("checking")}</p> : null}
          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Tile tone="green" value={result.productsCreated} label={t("tiles.created")} />
                <Tile tone="blue" value={result.productsUpdated} label={t("tiles.updated")} />
                <Tile value={result.formatsCreated + result.formatsUpdated} label={t("tiles.formats")} />
                <Tile value={result.categoriesCreated} label={t("tiles.categories")} />
              </div>
              {hideMissing && result.ok ? (
                <p className="m-0 text-[15px] text-muted">{t("willHide", { count: result.formatsHidden })}</p>
              ) : null}
              {result.errors.length ? (
                <div
                  role="alert"
                  data-testid="import-errors"
                  className="flex flex-col gap-2 rounded-xl border border-red-300 bg-[#FEF2F2] p-4"
                >
                  <strong className="text-[19px] text-[#991B1B]">
                    {t("errorsTitle", { count: result.errors.length })}
                  </strong>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {result.errors.slice(0, 100).map((e, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <span className="num shrink-0 rounded-md bg-[#991B1B] px-2 py-0.5 text-[15px] font-semibold text-white">
                          {e.line > 0 ? t("line", { n: e.line }) : t("file")}
                        </span>
                        <span>{e.message}</span>
                      </li>
                    ))}
                  </ul>
                  {result.errors.length > 100 ? (
                    <span className="text-[15px]">{t("moreErrors", { count: result.errors.length - 100 })}</span>
                  ) : null}
                </div>
              ) : (
                <p className="m-0 rounded-xl border border-green-300 bg-[#F0FDF4] px-4 py-3 text-green-900">
                  <strong>{t("allGood")}</strong> {t("allGoodHint")}
                </p>
              )}
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full border-collapse text-[16px]">
                  <thead className="bg-gray-50 text-[15px] text-muted">
                    <tr>
                      <th className="px-3 py-2.5 text-start font-semibold">{t("cols.line")}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t("cols.ref")}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t("cols.product")}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t("cols.format")}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{t("cols.price")}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{t("cols.result")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.preview.map((r) => (
                      <tr key={r.line} className="border-t border-line">
                        <td className="num px-3 py-2 text-muted">{r.line}</td>
                        <td className="px-3 py-2 font-semibold whitespace-nowrap" dir="ltr">
                          {r.ref}
                        </td>
                        <td className="px-3 py-2">{r.name}</td>
                        <td className="px-3 py-2">{r.format}</td>
                        <td className="num px-3 py-2 text-end font-semibold">{r.price}</td>
                        <td className="px-3 py-2">
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-[14px] font-semibold whitespace-nowrap",
                              r.status === "new"
                                ? "bg-[#DCFCE7] text-[#166534]"
                                : r.status === "newFormat"
                                  ? "bg-[#DBEAFE] text-[#1E3A8A]"
                                  : "bg-[#E5E7EB] text-[#374151]",
                            )}
                          >
                            {t(`status.${r.status}`)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="m-0 text-[15px] text-muted">
                {t("previewNote", { shown: result.preview.length, n: formatInt(result.rows) })}
              </p>
            </>
          ) : null}

          <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-3 rounded-[14px] border-2 border-primary bg-surface p-3 shadow-lg md:px-5">
            <span className="min-w-0 flex-1 text-[15px] text-muted">
              {checking
                ? t("checking")
                : result && !result.ok
                  ? t("barErrors", { count: result.errors.length })
                  : result
                    ? t("barReady", { n: formatInt(result.rows) })
                    : ""}
            </span>
            <Button type="button" variant="secondary" onClick={reset} disabled={importing}>
              {t("cancel")}
            </Button>
            <Button type="button" size="lg" onClick={onImport} disabled={!ready || importing} pending={importing}>
              {t("import", { count: products })}
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}

function Tile({ value, label, tone }: { value: number; label: string; tone?: "green" | "blue" }) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-xl px-4 py-3",
        tone === "green" ? "bg-[#DCFCE7]" : tone === "blue" ? "bg-[#DBEAFE]" : "bg-gray-100",
      )}
    >
      <span className="num text-[28px] leading-tight font-bold">{formatInt(value)}</span>
      <span className="text-[15px]">{label}</span>
    </div>
  );
}
