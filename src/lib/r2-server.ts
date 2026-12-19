import "server-only";

import { createClient } from "@/lib/supabase/server";
import { isR2Key } from "@/lib/images";

/**
 * Deletes files on R2 through the r2-sign Edge Function, with the user's own
 * session (the function re-checks permissions and refuses files still in use).
 * The R2 secret key never reaches the Next.js app. Best effort: a file left
 * behind costs a few KB, a missing row would break a page.
 */
export async function deleteR2Files(keys: (string | null | undefined)[]) {
  const list = [...new Set(keys.filter((k): k is string => !!k && isR2Key(k)))];
  if (!list.length) return true;
  const supabase = await createClient();
  for (let i = 0; i < list.length; i += 100) {
    const { data, error } = await supabase.functions.invoke("r2-sign", {
      body: { action: "delete", keys: list.slice(i, i + 100) },
    });
    if (error || !data?.ok) {
      console.error("r2 delete failed", error?.message ?? data);
      return false;
    }
  }
  return true;
}
