"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { addProductImages, clearProductPhotos, existingPhotos, productsBySku } from "@/app/actions/admin-products";
import {
  collectFiles,
  filesFromDrop,
  parseMapping,
  readNames,
  reportCsv,
  type ReportLine,
  type Wanted,
} from "@/lib/bulk-photos";
import { removeUploaded, signProductPhotos, uploadToSlot, type SignedPhoto } from "@/lib/photo-upload";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/*
 * "Photos en lot" (products.manage), built for ~5 000 products:
 *  1. drop files, a folder or a ZIP (+ optional mapping CSV "fichier;reference")
 *  2. summary: matched / not recognised / already sent / products that already
 *     have photos (Remplacer, Ajouter après, Ignorer). Nothing is sent yet.
 *  3. queue: 4 photos at a time, each made in two sizes in the browser and
 *     sent straight to R2, 3 tries per photo, pause/resume. A product's photos
 *     are recorded once all of them are done.
 *  4. report (also as CSV); failed photos can be sent again.
 * Re-dropping the same files skips photos already recorded (same file name
 * for the same product), so a long run can be resumed after closing the page.
 */

const PARALLEL = 4;
const TRIES = 3;

type Item = { w: Wanted; productId: number; sku: string };
type Group = { productId: number; sku: string; items: Item[]; existing: number };
type Plan = {
  groups: Group[];
  unmatched: string[];
  others: string[];
  already: { file: string; sku: string }[];
  photos: number;
};
type Choice = "append" | "replace" | "skip";
type Progress = { sent: number; failed: number; total: number };

export function BulkPhotos() {
  const t = useTranslations("adminImport.photos");
  const [phase, setPhase] = useState<"pick" | "reading" | "summary" | "uploading" | "done">("pick");
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [choice, setChoice] = useState<Choice>("append");
  const [progress, setProgress] = useState<Progress>({ sent: 0, failed: 0, total: 0 });
  const [paused, setPaused] = useState(false);
  const [report, setReport] = useState<ReportLine[]>([]);
  const [retry, setRetry] = useState<Group[]>([]);
  const pausedRef = useRef(false);
  const waiters = useRef<(() => void)[]>([]);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  // A long run must not be lost by closing the tab by mistake
  useEffect(() => {
    if (phase !== "uploading") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);

  // The folder picker needs a non-standard attribute
  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const R = {
    sent: t("report.sent"),
    already: t("report.already"),
    ignored: t("report.ignored"),
    failed: t("report.failed"),
    unmatched: t("report.unmatched"),
    notPhoto: t("report.notPhoto"),
  };

  function reset() {
    setPhase("pick");
    setPlan(null);
    setReport([]);
    setRetry([]);
    setError(null);
    setProgress({ sent: 0, failed: 0, total: 0 });
  }

  // ---------- 1-2. read the files and prepare the summary ----------
  async function onFiles(files: File[]) {
    if (!files.length) return;
    reset();
    setPhase("reading");
    try {
      const got = await collectFiles(files);
      if (!got.photos.length) {
        setError(t("noPhotos"));
        setPhase("pick");
        return;
      }
      const wanted = readNames(got.photos, parseMapping(got.mappingTexts));

      // References → products (2 000 per call)
      const refs = [...new Set(wanted.flatMap((w) => w.refs))];
      const map: Record<string, number> = {};
      for (let i = 0; i < refs.length; i += 2000) {
        const r = await productsBySku(refs.slice(i, i + 2000));
        if (!r.ok) throw new Error(r.error);
        Object.assign(map, r.map);
      }
      const byProduct = new Map<number, Group>();
      const unmatched: string[] = [];
      for (const w of wanted) {
        const hit = w.refs.findIndex((r) => map[r] !== undefined);
        if (hit < 0) {
          unmatched.push(w.src.name);
          continue;
        }
        const productId = map[w.refs[hit]];
        // "AB-2.jpg" matched as the reference "AB-2" itself: it is that product's main photo
        const n = hit === 0 && !w.viaMapping ? 1 : w.n;
        const g = byProduct.get(productId) ?? { productId, sku: w.refs[hit], items: [], existing: 0 };
        g.items.push({ w: { ...w, n }, productId, sku: w.refs[hit] });
        byProduct.set(productId, g);
      }

      // What each product already has: skip photos already sent (same file name)
      const ids = [...byProduct.keys()];
      const already: Plan["already"] = [];
      for (let i = 0; i < ids.length; i += 1000) {
        const r = await existingPhotos(ids.slice(i, i + 1000));
        if (!r.ok) throw new Error(r.error);
        for (const [id, e] of Object.entries(r.byProduct)) {
          const g = byProduct.get(Number(id))!;
          g.existing = e.count;
          const names = new Set(e.names.map((n) => n.toLowerCase()));
          g.items = g.items.filter((it) => {
            if (!names.has(it.w.src.name.toLowerCase())) return true;
            already.push({ file: it.w.src.name, sku: g.sku });
            return false;
          });
        }
      }
      const groups = [...byProduct.values()].filter((g) => g.items.length);
      for (const g of groups) g.items.sort((a, b) => a.w.n - b.w.n || a.w.src.name.localeCompare(b.w.src.name));
      setPlan({ groups, unmatched, others: got.others, already, photos: wanted.length });
      setPhase("summary");
    } catch (e) {
      console.error(e);
      setError(e instanceof Error && e.message ? e.message : t("readFailed"));
      setPhase("pick");
    }
  }

  // ---------- 3. the queue ----------
  async function waitIfPaused() {
    while (pausedRef.current) await new Promise<void>((r) => waiters.current.push(r));
  }
  function setPause(v: boolean) {
    pausedRef.current = v;
    setPaused(v);
    if (!v) waiters.current.splice(0).forEach((r) => r());
  }

  async function run(groups: Group[], mode: (g: Group) => Choice, base: ReportLine[]) {
    const lines = [...base];
    const failedGroups: Group[] = [];
    const todo = groups.filter((g) => mode(g) !== "skip");
    for (const g of groups)
      if (mode(g) === "skip")
        for (const it of g.items) lines.push({ file: it.w.src.name, reference: g.sku, result: R.ignored, detail: "" });
    const total = todo.reduce((a, g) => a + g.items.length, 0);
    let sent = 0;
    let failed = 0;
    setProgress({ sent, failed, total });
    setPhase("uploading");

    // One job per photo; each product keeps its results until all its photos are done
    type Done = { item: Item; path?: string; thumb?: string; error?: string };
    const results = new Map<number, Done[]>();
    const slots = new Map<number, Promise<SignedPhoto[]>>();
    const jobs = todo.flatMap((g) => g.items.map((item, idx) => ({ g, item, idx })));

    const slotFor = async (g: Group, idx: number) => {
      const chunk = Math.floor(idx / 20);
      const k = g.productId * 1000 + chunk;
      if (!slots.has(k)) {
        const names = g.items.slice(chunk * 20, chunk * 20 + 20).map((i) => i.w.src.name);
        slots.set(k, signProductPhotos(g.productId, names));
      }
      return (await slots.get(k)!)[idx % 20];
    };

    const finishGroup = async (g: Group) => {
      // Photos finish in any order (4 at a time): back to the order of their names
      const done = results.get(g.productId)!.sort((x, y) => g.items.indexOf(x.item) - g.items.indexOf(y.item));
      const ok = done.filter((d) => d.path);
      let recordError: string | null = null;
      if (ok.length) {
        const m = mode(g);
        if (m === "replace" && g.existing) {
          const c = await clearProductPhotos([g.productId]);
          if (!c.ok) recordError = c.error;
        }
        if (!recordError) {
          const r = await addProductImages(
            g.productId,
            ok.map((d, i) => ({
              path: d.path!,
              thumb: d.thumb!,
              name: d.item.w.src.name,
              // Added after existing photos: no fixed place
              ...(m === "append" && g.existing ? {} : { position: i }),
            })),
          );
          if (!r.ok) recordError = r.error;
        }
        if (recordError) await removeUploaded(ok.flatMap((d) => [d.path!, d.thumb!]));
      }
      const retryItems: Item[] = [];
      for (const d of done) {
        const err = d.error ?? (d.path && recordError ? recordError : null);
        if (err) retryItems.push(d.item);
        lines.push({
          file: d.item.w.src.name,
          reference: g.sku,
          result: err ? R.failed : R.sent,
          detail: err ?? "",
        });
      }
      const nowSent = ok.length && !recordError ? ok.length : 0;
      sent += nowSent;
      failed += done.length - nowSent;
      setProgress({ sent, failed, total });
      if (retryItems.length) failedGroups.push({ ...g, items: retryItems, existing: g.existing || nowSent });
    };

    const pending = new Map(todo.map((g) => [g.productId, g.items.length]));
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        await waitIfPaused();
        const { g, item, idx } = jobs[next++];
        let done: Done = { item, error: t("report.unknown") };
        try {
          const file = await item.w.src.load();
          let slot = await slotFor(g, idx);
          for (let attempt = 1; ; attempt++) {
            try {
              const r = await uploadToSlot(slot, file, 1);
              done = { item, path: r.path, thumb: r.thumb };
              break;
            } catch (e) {
              if (attempt >= TRIES) throw e;
              // An expired link (403) gets a fresh one
              if (e instanceof Error && /403/.test(e.message))
                slot = (await signProductPhotos(g.productId, [item.w.src.name]))[0];
              await new Promise((r) => setTimeout(r, 1000 * attempt));
            }
          }
        } catch (e) {
          console.error(item.w.src.name, e);
          const unreadable = e instanceof Error && /decode|load|image|canvas/i.test(e.message);
          done = { item, error: unreadable ? t("report.unreadable") : t("report.uploadError") };
        }
        const list = results.get(g.productId) ?? [];
        list.push(done);
        results.set(g.productId, list);
        const left = pending.get(g.productId)! - 1;
        pending.set(g.productId, left);
        if (left === 0) await finishGroup(g);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, jobs.length) }, worker));

    setReport(lines);
    setRetry(failedGroups);
    setPhase("done");
  }

  function start() {
    if (!plan) return;
    const base: ReportLine[] = [
      ...plan.already.map((a) => ({ file: a.file, reference: a.sku, result: R.already, detail: "" })),
      ...plan.unmatched.map((f) => ({ file: f, reference: "", result: R.unmatched, detail: "" })),
      ...plan.others.map((f) => ({ file: f, reference: "", result: R.notPhoto, detail: "" })),
    ];
    void run(plan.groups, (g) => (g.existing ? choice : "append"), base);
  }

  function retryFailed() {
    // Earlier lines stay; every failed photo is tried again and gets a new line
    void run(
      retry,
      () => "append",
      report.filter((l) => l.result !== R.failed),
    );
  }

  function downloadReport() {
    const csv = reportCsv(report, [
      t("report.colFile"),
      t("report.colRef"),
      t("report.colResult"),
      t("report.colDetail"),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "rapport-photos.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- screen ----------
  const toSend = plan ? plan.groups.reduce((a, g) => a + g.items.length, 0) : 0;
  const withPhotos = plan ? plan.groups.filter((g) => g.existing > 0) : [];
  const sendCount = plan
    ? plan.groups.filter((g) => !(g.existing && choice === "skip")).reduce((a, g) => a + g.items.length, 0)
    : 0;
  const count = (kind: string) => report.filter((l) => l.result === kind).length;
  const busy = phase === "reading" || phase === "uploading";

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
      <p className="m-0 text-[16px] text-muted">
        {t.rich("helpMapping", {
          b: (c) => (
            <strong>
              <bdi dir="ltr">{c}</bdi>
            </strong>
          ),
        })}
      </p>

      {phase === "pick" || phase === "reading" ? (
        <>
          <div
            className={cn(
              "flex min-h-[140px] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-primary bg-primary-tint p-5 text-center",
              busy && "pointer-events-none opacity-60",
            )}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void filesFromDrop(e.dataTransfer).then(onFiles);
            }}
            data-testid="bulk-drop"
          >
            <p className="m-0 font-semibold text-primary">{t("drop")}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button type="button" variant="primary" onClick={() => filesInput.current?.click()} disabled={busy}>
                {t("chooseFiles")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => folderInput.current?.click()} disabled={busy}>
                {t("chooseFolder")}
              </Button>
            </div>
            <input
              ref={filesInput}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,.zip,application/zip,.csv,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-label={t("chooseFiles")}
              data-testid="bulk-files"
              onChange={(e) => {
                void onFiles([...(e.currentTarget.files ?? [])]);
                e.currentTarget.value = "";
              }}
            />
            <input
              ref={folderInput}
              type="file"
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-label={t("chooseFolder")}
              onChange={(e) => {
                void onFiles([...(e.currentTarget.files ?? [])]);
                e.currentTarget.value = "";
              }}
            />
          </div>
          {phase === "reading" ? (
            <p role="status" className="m-0 font-semibold text-primary">
              {t("reading")}
            </p>
          ) : null}
        </>
      ) : null}

      {error ? (
        <p role="alert" className="m-0 rounded-[10px] border border-red-300 bg-red-50 px-4 py-3 text-red-800">
          {error}
        </p>
      ) : null}

      {phase === "summary" && plan ? (
        <div className="flex flex-col gap-4" data-testid="bulk-summary">
          <p className="m-0 rounded-[10px] border border-primary-border bg-primary-tint-2 px-4 py-3 text-[19px]">
            {t.rich("matched", {
              photos: toSend,
              products: plan.groups.length,
              strong: (c) => <strong className="num">{c}</strong>,
            })}
          </p>
          {plan.already.length ? (
            <p className="m-0 rounded-[10px] border border-line bg-gray-50 px-4 py-3">
              {t("alreadySent", { count: plan.already.length })}
            </p>
          ) : null}
          {plan.unmatched.length || plan.others.length ? (
            <details className="rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800" open>
              <summary className="cursor-pointer font-semibold">
                {t("unmatched", { count: plan.unmatched.length + plan.others.length })}
              </summary>
              <ul className="m-0 mt-2 max-h-48 list-disc overflow-auto ps-6" dir="ltr">
                {[...plan.unmatched, ...plan.others].slice(0, 500).map((f) => (
                  <li key={f}>
                    <bdi>{f}</bdi>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {withPhotos.length ? (
            <fieldset className="m-0 flex flex-col gap-2 rounded-[10px] border border-line p-4">
              <legend className="px-1 font-semibold">{t("existingQuestion", { count: withPhotos.length })}</legend>
              {(["append", "replace", "skip"] as const).map((c) => (
                <label
                  key={c}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-[10px] border-2 border-line px-3 has-checked:border-primary has-checked:bg-primary-tint"
                >
                  <input
                    type="radio"
                    name="existing"
                    value={c}
                    checked={choice === c}
                    onChange={() => setChoice(c)}
                    className="size-5"
                  />
                  {t(`choice.${c}`)}
                </label>
              ))}
            </fieldset>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="button" size="lg" onClick={start} disabled={sendCount === 0}>
              {t("send", { count: sendCount })}
            </Button>
            <Button type="button" size="lg" variant="secondary" onClick={reset}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      ) : null}

      {phase === "uploading" ? (
        <div className="flex flex-col gap-3" data-testid="bulk-progress">
          <p role="status" aria-live="polite" className="m-0 text-[19px] font-semibold">
            {t("progress", { sent: formatInt(progress.sent), total: formatInt(progress.total) })}
            {progress.failed ? (
              <span className="text-red-800"> · {t("progressFailed", { count: progress.failed })}</span>
            ) : null}
            {paused ? <span className="text-amber-800"> · {t("pausedNote")}</span> : null}
          </p>
          <progress
            className="h-4 w-full accent-primary"
            max={Math.max(1, progress.total)}
            value={progress.sent + progress.failed}
            aria-label={t("progressLabel")}
          />
          <p className="m-0 text-[16px] text-muted">{t("keepOpen")}</p>
          <div>
            <Button type="button" variant="secondary" size="lg" onClick={() => setPause(!paused)}>
              {paused ? t("resume") : t("pause")}
            </Button>
          </div>
        </div>
      ) : null}

      {phase === "done" ? (
        <div className="flex flex-col gap-3" data-testid="bulk-report">
          <div role="status" className="grid gap-2 sm:grid-cols-2">
            <p className="m-0 rounded-[10px] border border-green-300 bg-green-100 px-4 py-3 text-green-900">
              <strong className="num">{count(R.sent)}</strong> {t("report.sentLabel", { count: count(R.sent) })}
            </p>
            <p className="m-0 rounded-[10px] border border-line bg-gray-50 px-4 py-3">
              <strong className="num">{count(R.already) + count(R.ignored)}</strong>{" "}
              {t("report.skippedLabel", { count: count(R.already) + count(R.ignored) })}
            </p>
            <p
              className={cn(
                "m-0 rounded-[10px] border px-4 py-3",
                count(R.failed) ? "border-red-300 bg-red-50 text-red-800" : "border-line bg-gray-50",
              )}
            >
              <strong className="num">{count(R.failed)}</strong> {t("report.failedLabel", { count: count(R.failed) })}
            </p>
            <p
              className={cn(
                "m-0 rounded-[10px] border px-4 py-3",
                count(R.unmatched) + count(R.notPhoto)
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-line bg-gray-50",
              )}
            >
              <strong className="num">{count(R.unmatched) + count(R.notPhoto)}</strong>{" "}
              {t("report.unmatchedLabel", { count: count(R.unmatched) + count(R.notPhoto) })}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {retry.length ? (
              <Button type="button" size="lg" onClick={retryFailed}>
                {t("retry", { count: retry.reduce((a, g) => a + g.items.length, 0) })}
              </Button>
            ) : null}
            <Button type="button" size="lg" variant="secondary" onClick={downloadReport}>
              {t("downloadReport")}
            </Button>
            <Button type="button" size="lg" variant="secondary" onClick={reset}>
              {t("again")}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
