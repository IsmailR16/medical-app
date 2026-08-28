import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getLocale, getTranslations } from "next-intl/server";
import { LegalDoc } from "@/components/marketing/LegalDoc";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal.privacyPolicy");
  return { title: t("title"), description: t("metaDescription") };
}

// NOTE: the English document (docs/legal/privacy-policy.en.md) is an
// AI-drafted translation of the Swedish original. It has not had legal
// review — don't treat it as authoritative until it has.
export default async function IntegritetspolicyPage() {
  const locale = await getLocale();
  const t = await getTranslations("legal.privacyPolicy");
  const filePath = path.join(
    process.cwd(),
    "docs",
    "legal",
    `privacy-policy.${locale}.md`
  );

  let content: string;
  try {
    content = await readFile(filePath, "utf8");
  } catch {
    content = t("fallback");
  }

  return <LegalDoc title={t("title")} content={content} />;
}
