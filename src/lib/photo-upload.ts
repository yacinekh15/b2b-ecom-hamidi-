"use client";

import imageCompression from "browser-image-compression";
import { createClient } from "@/lib/supabase/client";

/** Photos the browser can read; HEIC only where the browser decodes it (Safari). */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const PHOTO_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;

/** Sizes from the brief: large for the product page, thumbnail for lists. */
const LARGE = { maxWidthOrHeight: 1200, initialQuality: 0.8, maxSizeMB: 0.35 };
const THUMB = { maxWidthOrHeight: 320, initialQuality: 0.75, maxSizeMB: 0.05 };
const CACHE = "public, max-age=31536000, immutable";

let webpOk: boolean | undefined;
/** Safari before 17 cannot write WebP from a canvas: JPEG is used there. */
function canWriteWebp() {
  if (webpOk === undefined) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    webpOk = c.toDataURL("image/webp").startsWith("data:image/webp");
  }
  return webpOk;
}

export function photoFormat() {
  return canWriteWebp()
    ? ({ type: "image/webp", ext: "webp" } as const)
    : ({ type: "image/jpeg", ext: "jpg" } as const);
}

/** The two sizes of one photo, made in the browser before upload. */
export async function makeTwoSizes(file: File | Blob) {
  const { type } = photoFormat();
  // The worker version loads its script from a public CDN: stay on our own page
  const common = { fileType: type, useWebWorker: false } as const;
  const src = file instanceof File ? file : new File([file], "photo", { type: file.type || "image/jpeg" });
  const large = await imageCompression(src, { ...LARGE, ...common });
  const thumb = await imageCompression(large, { ...THUMB, ...common });
  return { large, thumb, type };
}

export type SignedPhoto = { name: string; key: string; thumb_key: string; url: string; thumb_url: string };

export class R2Error extends Error {}

/** Calls the r2-sign Edge Function with the user's session. */
export async function r2Sign<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await createClient().functions.invoke("r2-sign", { body });
  if (error || !data?.ok) {
    let message = (data as { error?: string } | null)?.error;
    // functions.invoke puts the JSON body of a 4xx/5xx in error.context
    const ctx = (error as { context?: Response } | null)?.context;
    if (!message && ctx && typeof ctx.json === "function") {
      try {
        message = (await ctx.json())?.error;
      } catch {}
    }
    throw new R2Error(message || "r2-sign failed");
  }
  return data as T;
}

/** Upload links for up to 20 photos of one product. */
export async function signProductPhotos(productId: number, names: string[]) {
  const { ext } = photoFormat();
  const res = await r2Sign<{ files: SignedPhoto[] }>({
    action: "sign_product_photos",
    product_id: productId,
    files: names.map((name) => ({ name, ext })),
  });
  return res.files;
}

/** PUT one file to its presigned URL, with up to `tries` attempts. */
export async function putFile(url: string, blob: Blob, type: string, tries = 3) {
  let last: unknown;
  for (let n = 0; n < tries; n++) {
    try {
      const res = await fetch(url, {
        method: "PUT",
        body: blob,
        headers: { "Content-Type": type, "Cache-Control": CACHE },
      });
      if (res.ok) return;
      last = new Error(`HTTP ${res.status}`);
      if (res.status === 403) break; // expired or refused link: retrying will not help
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 800 * (n + 1)));
  }
  throw last;
}

/** Compresses and uploads one photo (both sizes) to the given signed slot. */
export async function uploadToSlot(slot: SignedPhoto, file: File | Blob, tries = 3) {
  const { large, thumb, type } = await makeTwoSizes(file);
  await putFile(slot.url, large, type, tries);
  await putFile(slot.thumb_url, thumb, type, tries);
  return { path: slot.key, thumb: slot.thumb_key, sizes: { large: large.size, thumb: thumb.size } };
}

/** Photo editor: uploads photos of one product (20 per signing call); returns their keys. */
export async function uploadProductPhotos(productId: number, files: File[], onEach?: (done: number) => void) {
  const out: { path: string; thumb: string; name: string }[] = [];
  for (let start = 0; start < files.length; start += 20) {
    const batch = files.slice(start, start + 20);
    const slots = await signProductPhotos(
      productId,
      batch.map((f) => f.name),
    );
    try {
      for (let i = 0; i < batch.length; i++) {
        onEach?.(start + i + 1);
        const r = await uploadToSlot(slots[i], batch[i]);
        out.push({ path: r.path, thumb: r.thumb, name: batch[i].name });
      }
    } catch (e) {
      // Files that did reach R2 are removed (missing ones are ignored)
      await removeUploaded([...out.flatMap((o) => [o.path, o.thumb]), ...slots.flatMap((s) => [s.key, s.thumb_key])]);
      throw e;
    }
  }
  return out;
}

/** Removes uploaded files when recording them failed (best effort). */
export async function removeUploaded(keys: string[]) {
  if (!keys.length) return;
  try {
    await r2Sign({ action: "delete", keys });
  } catch {}
}
