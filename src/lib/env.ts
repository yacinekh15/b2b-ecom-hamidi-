// Public configuration. The service_role key must NEVER appear here:
// it lives only in the Edge Function's environment on Supabase.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
// The Vercel ↔ Supabase integration may name it NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
export const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!;
export const USER_EMAIL_DOMAIN = process.env.NEXT_PUBLIC_USER_EMAIL_DOMAIN!;

/** Login is by username; Supabase Auth only knows the hidden email. */
export function usernameToEmail(username: string) {
  return `${username.trim().toLowerCase()}@${USER_EMAIL_DOMAIN}`;
}

export function publicStorageUrl(bucket: string, path: string) {
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;
}
