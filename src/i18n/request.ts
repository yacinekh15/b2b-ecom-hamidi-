import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "./config";

// No locale in the URL: the same French routes serve both languages.
// The choice lives in a cookie (and in profiles.preferred_lang for users).
export default getRequestConfig(async () => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(value) ? value : defaultLocale;
  return {
    locale,
    timeZone: "Africa/Algiers",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
