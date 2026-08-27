"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { setLocaleAction } from "@/lib/i18n/actions";
import type { Locale } from "@/i18n/request";

/** Shared toggle logic for the sidebar and marketing-nav language switchers. */
export function useLocaleSwitch() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const target: Locale = locale === "sv" ? "en" : "sv";

  function switchLocale() {
    startTransition(async () => {
      // Setting the cookie alone doesn't re-render already-mounted Server
      // Components (root layout's getLocale(), translated page copy, etc.) —
      // router.refresh() re-fetches the current route's RSC tree so it picks
      // up the new cookie immediately, without a full page reload.
      await setLocaleAction(target);
      router.refresh();
    });
  }

  return { locale, target, isPending, switchLocale };
}
