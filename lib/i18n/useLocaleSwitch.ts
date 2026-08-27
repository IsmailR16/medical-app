"use client";

import { useTransition } from "react";
import { useLocale } from "next-intl";
import { setLocaleAction } from "@/lib/i18n/actions";
import type { Locale } from "@/i18n/request";

/** Shared toggle logic for the sidebar and marketing-nav language switchers. */
export function useLocaleSwitch() {
  const locale = useLocale() as Locale;
  const [isPending, startTransition] = useTransition();
  const target: Locale = locale === "sv" ? "en" : "sv";

  function switchLocale() {
    startTransition(() => {
      setLocaleAction(target);
    });
  }

  return { locale, target, isPending, switchLocale };
}
