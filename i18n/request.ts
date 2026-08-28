import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

export const locales = ["sv", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "sv";
export const LOCALE_COOKIE = "NEXT_LOCALE";

function resolveLocale(value: string | undefined): Locale {
  return (locales as readonly string[]).includes(value ?? "")
    ? (value as Locale)
    : defaultLocale;
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE)?.value);

  const common = (await import(`../messages/${locale}/common.json`)).default;
  const marketing = (await import(`../messages/${locale}/marketing.json`)).default;
  const legal = (await import(`../messages/${locale}/legal.json`)).default;
  const dashboard = (await import(`../messages/${locale}/dashboard.json`)).default;

  return {
    locale,
    messages: {
      common,
      marketing,
      legal,
      dashboard,
    },
  };
});
