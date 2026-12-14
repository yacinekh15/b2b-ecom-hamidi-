"use client";

import { createBrowserClient } from "@supabase/ssr";
import { parseCookie, stringifySetCookie } from "cookie";
import type { Database } from "@/lib/database.types";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { applyRemember, REMEMBER_COOKIE } from "./remember";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Browser client (anon key + the user's session cookie). One per tab. */
export function createClient() {
  client ??= createBrowserClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        const all = parseCookie(document.cookie);
        return Object.entries(all).map(([name, value]) => ({ name, value: value ?? "" }));
      },
      setAll(cookiesToSet) {
        const remember = parseCookie(document.cookie)[REMEMBER_COOKIE] !== "0";
        cookiesToSet.forEach(({ name, value, options }) => {
          const o = applyRemember(options, remember) ?? {};
          document.cookie = stringifySetCookie({
            name,
            value,
            path: o.path ?? "/",
            maxAge: o.maxAge,
            expires: o.expires instanceof Date ? o.expires : undefined,
            sameSite: (o.sameSite as "lax" | "strict" | "none" | undefined) ?? "lax",
            secure: o.secure,
            domain: o.domain,
          });
        });
      },
    },
  });
  return client;
}
