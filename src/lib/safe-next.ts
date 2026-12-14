/** Only allow internal redirects like "/commande" (never "//evil.com"). */
export function safeNext(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.startsWith("/connexion") || value.startsWith("/deconnexion")) return null;
  return value;
}
