import { ClerkProvider } from "@clerk/nextjs";
import { svSE } from "@clerk/localizations/sv-SE";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";

export async function LocalizedClerkProvider({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <ClerkProvider localization={locale === "sv" ? svSE : undefined}>
      {children}
    </ClerkProvider>
  );
}
