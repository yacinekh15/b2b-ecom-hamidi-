/**
 * "Rester connecté sur cet appareil".
 * When unchecked at login we store REMEMBER_COOKIE=0 (itself a session
 * cookie) and turn every Supabase auth cookie into a session cookie too,
 * so closing the browser logs the user out. Deletions (maxAge 0) are kept.
 */
export const REMEMBER_COOKIE = "sb-remember";

type Opts = { maxAge?: number; expires?: Date | number | string } & Record<string, unknown>;

export function applyRemember<T extends Opts | undefined>(options: T, remember: boolean): T {
  if (remember || !options) return options;
  if (typeof options.maxAge === "number" && options.maxAge <= 0) return options; // deletion
  const { maxAge: _m, expires: _e, ...rest } = options;
  void _m;
  void _e;
  return rest as T;
}
