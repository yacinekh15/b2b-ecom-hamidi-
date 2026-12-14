"use client";

import imageCompression from "browser-image-compression";
import { createClient } from "@/lib/supabase/client";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const BUCKET = "product-images";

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

/** Shrinks a photo to at most 1600 px, WebP quality 0.8 (before upload). */
export async function compressPhoto(file: File) {
  const type = canWriteWebp() ? "image/webp" : "image/jpeg";
  const blob = await imageCompression(file, {
    maxWidthOrHeight: 1600,
    maxSizeMB: 1,
    initialQuality: 0.8,
    fileType: type,
    // The worker version loads its script from a public CDN: stay on our own page
    useWebWorker: false,
  });
  return { blob, type, ext: type === "image/webp" ? "webp" : "jpg" };
}

/**
 * Compresses and uploads one photo to `product-images/{productId}/{uuid}.webp`
 * with the user's session (Storage policy: products.manage). Returns the path;
 * the server action then records it in product_images.
 */
export async function uploadProductPhoto(productId: number, file: File) {
  const { blob, type, ext } = await compressPhoto(file);
  const path = `${productId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await createClient().storage.from(BUCKET).upload(path, blob, {
    contentType: type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** Removes uploaded files when recording them failed (best effort). */
export async function removeUploaded(paths: string[]) {
  if (paths.length) await createClient().storage.from(BUCKET).remove(paths);
}
