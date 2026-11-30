import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { defaultLocale, isLocaleEnabled, LOCALE_COOKIE } from "./config";

export async function getAppLocale() {
  const cookieStore = await cookies();
  const preference = cookieStore.get(LOCALE_COOKIE)?.value;
  return isLocaleEnabled(preference) ? preference : defaultLocale;
}

export default getRequestConfig(async () => {
  const locale = await getAppLocale();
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
