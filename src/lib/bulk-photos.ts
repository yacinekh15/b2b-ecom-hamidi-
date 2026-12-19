"use client";

import Papa from "papaparse";
import { PHOTO_EXT } from "@/lib/photo-upload";

/**
 * Bulk photos, the part without any screen: reading files, folders and ZIPs,
 * the optional mapping CSV, matching names to references, the CSV report.
 */

/** One photo to send. Files inside a ZIP are only unpacked when sent. */
export type Source = { name: string; size: number; load: () => Promise<File> };

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};
const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;
/** macOS and Windows clutter: "__MACOSX/…", ".DS_Store", "._photo.jpg", "Thumbs.db". */
const isJunk = (path: string) => /(^|[\\/])(__MACOSX|\.)/.test(path) || /thumbs\.db$/i.test(path);

export type Collected = { photos: Source[]; mappingTexts: string[]; others: string[] };

async function readZip(file: File, out: Collected) {
  const JSZip = (await import("jszip")).default;
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    out.others.push(file.name);
    return;
  }
  const pending: Promise<void>[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir || isJunk(path)) return;
    const name = baseName(path);
    if (PHOTO_EXT.test(name)) {
      const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
      out.photos.push({
        name,
        size,
        load: async () => new File([await entry.async("blob")], name, { type: MIME[extOf(name)] }),
      });
    } else if (/\.csv$/i.test(name)) {
      pending.push(entry.async("string").then((t) => void out.mappingTexts.push(t)));
    } else out.others.push(name);
  });
  await Promise.all(pending);
}

/** Sorts dropped or picked files: photos, ZIPs (opened), mapping CSV, the rest. */
export async function collectFiles(files: File[]): Promise<Collected> {
  const out: Collected = { photos: [], mappingTexts: [], others: [] };
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    if (isJunk(path)) continue;
    if (/\.zip$/i.test(f.name)) await readZip(f, out);
    else if (/\.csv$/i.test(f.name)) out.mappingTexts.push(await f.text());
    else if (PHOTO_EXT.test(f.name)) {
      const file = f.type ? f : new File([f], f.name, { type: MIME[extOf(f.name)] });
      out.photos.push({ name: f.name, size: f.size, load: async () => file });
    } else out.others.push(f.name);
  }
  return out;
}

type Entry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, ko: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (e: Entry[]) => void, ko: (e: unknown) => void) => void };
};

async function walk(entry: Entry, out: File[]) {
  if (entry.isFile && entry.file) {
    out.push(await new Promise<File>((ok, ko) => entry.file!(ok, ko)));
  } else if (entry.isDirectory && entry.createReader && !isJunk(entry.name)) {
    const reader = entry.createReader();
    // readEntries returns the folder in pieces of ~100
    for (;;) {
      const batch = await new Promise<Entry[]>((ok, ko) => reader.readEntries(ok, ko));
      if (!batch.length) break;
      for (const e of batch) await walk(e, out);
    }
  }
}

/** Dropped items: files, and whole folders (read recursively). */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items]
    .map((i) => (i.kind === "file" ? (i.webkitGetAsEntry?.() as Entry | null) : null))
    .filter((e): e is Entry => !!e);
  if (!entries.length) return [...dt.files];
  const out: File[] = [];
  for (const e of entries) await walk(e, out);
  return out;
}

/** Mapping CSV "fichier;reference" (header optional): file name → reference. */
export function parseMapping(texts: string[]) {
  const map = new Map<string, string>();
  for (const text of texts) {
    const { data } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: true, delimiter: "" });
    for (const row of data) {
      const [file, ref] = row.map((c) => (c ?? "").trim());
      if (!file || !ref || /^fichier$/i.test(file)) continue;
      map.set(file.toLowerCase(), ref);
    }
  }
  return map;
}

/** References are compared without case and without spaces. */
export const normRef = (s: string) => s.replace(/\s+/g, "").toLowerCase();

export type Wanted = {
  src: Source;
  /** candidate references, best first */
  refs: string[];
  /** order among this product's photos (1 = main) */
  n: number;
  viaMapping: boolean;
};

/**
 * "JV-01L.jpg" = main photo, "JV-01L-2.jpg" = 2nd photo… A mapping line wins
 * over the file name. "AB-2.jpg" may also be the reference "AB-2" itself:
 * the whole name is tried first.
 */
export function readNames(photos: Source[], mapping: Map<string, string>): Wanted[] {
  return photos.map((src, i) => {
    const stem = src.name.replace(/\.[^.]+$/, "");
    const mapped = mapping.get(src.name.toLowerCase()) ?? mapping.get(stem.toLowerCase());
    if (mapped) return { src, refs: [normRef(mapped)], n: 1000 + i, viaMapping: true };
    const whole = normRef(stem);
    const m = /^(.+)-(\d{1,2})$/.exec(whole);
    return { src, refs: m ? [whole, m[1]] : [whole], n: m ? Number(m[2]) : 1, viaMapping: false };
  });
}

export type ReportLine = { file: string; reference: string; result: string; detail: string };

/** Report as CSV (";" and UTF-8 with BOM, like the catalogue export, for Excel). */
export function reportCsv(lines: ReportLine[], header: [string, string, string, string]) {
  const cell = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [header, ...lines.map((l) => [l.file, l.reference, l.result, l.detail])];
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
