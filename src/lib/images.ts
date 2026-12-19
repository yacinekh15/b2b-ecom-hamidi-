import { SUPABASE_URL } from "@/lib/env";

/**
 * Every image URL of the site is built here (photos and logo).
 *
 * New files are on Cloudflare R2, served from NEXT_PUBLIC_IMAGES_BASE_URL:
 *   products/{product_id}/{uuid}.webp        large photo (1200 px)
 *   products/{product_id}/{uuid}_thumb.webp  thumbnail (320 px)
 *   branding/logo-<timestamp>-<random>.png   logo
 * Files uploaded before the move to R2 are still in Supabase Storage
 * ("{product_id}/{uuid}.webp" in "product-images", "logo-….png" in
 * "branding") and keep working; they have no thumbnail.
 */
export const IMAGES_BASE_URL = (process.env.NEXT_PUBLIC_IMAGES_BASE_URL ?? "").replace(/\/+$/, "");

/** Neutral grey picture, used when there is no photo. */
export const PLACEHOLDER_IMAGE =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#e5e7eb"/>' +
      '<g fill="none" stroke="#6b7280" stroke-width="1.2" transform="translate(6 6) scale(.5)">' +
      '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></g></svg>',
  );

const R2_KEY = /^(products|branding)\//;
const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

/** R2 key of the thumbnail that goes with a large photo key. */
export function thumbKeyOf(key: string) {
  return key.replace(/(\.[a-z0-9]+)$/i, "_thumb$1");
}

export function isR2Key(path: string) {
  return R2_KEY.test(path);
}

/** Public URL of a photo (or the logo); the grey placeholder when there is none. */
export function imageUrl(path: string | null | undefined, size: "thumb" | "large" = "large"): string {
  if (!path) return PLACEHOLDER_IMAGE;
  if (isR2Key(path)) {
    if (!IMAGES_BASE_URL) return PLACEHOLDER_IMAGE;
    const key = size === "thumb" && path.startsWith("products/") ? thumbKeyOf(path) : path;
    return `${IMAGES_BASE_URL}/${encodePath(key)}`;
  }
  // Before R2: Supabase Storage public buckets (no thumbnails there)
  const bucket = path.startsWith("logo-") ? "branding" : "product-images";
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${encodePath(path)}`;
}
