"use client";

import { Languages } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLocaleSwitch } from "@/lib/i18n/useLocaleSwitch";

interface LanguageSwitcherProps {
  collapsed: boolean;
  mobileOpen: boolean;
}

/** Sidebar language toggle — same pattern as FeedbackButton and the Tema button. */
export function LanguageSwitcher({ collapsed, mobileOpen }: LanguageSwitcherProps) {
  const { target, isPending, switchLocale } = useLocaleSwitch();
  const t = useTranslations("common.languageSwitcher");

  const targetLabel = target === "sv" ? "Svenska" : "English";
  const ariaLabel = target === "en" ? t("toEnglish") : t("toSwedish");

  return (
    <button
      onClick={switchLocale}
      disabled={isPending}
      className={`group flex items-center gap-3 py-2.5 rounded-xl transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] whitespace-nowrap w-full text-white/50 hover:bg-white/[0.06] hover:text-white/80 cursor-pointer disabled:opacity-50 ${
        collapsed && !mobileOpen ? "justify-center px-0" : "px-3"
      }`}
      aria-label={ariaLabel}
    >
      <Languages className="w-[18px] h-[18px] flex-shrink-0" strokeWidth={1.5} />
      {(mobileOpen || !collapsed) && (
        <span className="text-[13px] font-medium">{targetLabel}</span>
      )}
    </button>
  );
}
