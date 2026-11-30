"use server";

import { cookies } from "next/headers";
import { isLocaleEnabled, LOCALE_COOKIE, type Locale } from "@/i18n/config";

export async function setLocaleAction(locale: Locale) {
  if (!isLocaleEnabled(locale)) return;
  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
  });
}
