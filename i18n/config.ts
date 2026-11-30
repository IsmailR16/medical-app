export type Locale = "sv" | "en";
export const defaultLocale: Locale = "sv";
export const LOCALE_COOKIE = "NEXT_LOCALE";

// Add "en" here when English is available again.
const enabledLocales: readonly Locale[] = [defaultLocale];
export const canSwitchLocale = enabledLocales.length > 1;

export function isLocaleEnabled(value: unknown): value is Locale {
  return enabledLocales.some((locale) => locale === value);
}
