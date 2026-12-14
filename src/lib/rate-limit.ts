import "server-only";

/**
 * Simple in-memory sliding-window limiter for the login form.
 * Per server instance only (on Vercel each instance keeps its own count);
 * Supabase Auth applies its own limits on top. For stronger protection add
 * a Vercel Firewall rate-limit rule on POST /connexion.
 */
const hits = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return { ok: false as const, retryInSec: Math.ceil((windowMs - (now - list[0])) / 1000) };
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return { ok: true as const };
}

export function clearRateLimit(key: string) {
  hits.delete(key);
}
