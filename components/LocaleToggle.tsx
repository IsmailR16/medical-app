"use client";

import { useLocaleSwitch } from "@/lib/i18n/useLocaleSwitch";

/** Compact "SV"/"EN" text toggle for the public marketing nav. */
export function LocaleToggle({ className }: { className?: string }) {
  const { locale, target, isPending, switchLocale } = useLocaleSwitch();

  return (
    <button
      type="button"
      onClick={switchLocale}
      disabled={isPending}
      aria-label={locale === "sv" ? "Byt till engelska" : "Switch to Swedish"}
      className={
        className ??
        "text-[13px] font-medium text-[#64748B] hover:text-[#1D3557] transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] disabled:opacity-50 cursor-pointer"
      }
    >
      {target.toUpperCase()}
    </button>
  );
}
