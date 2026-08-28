import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getOrCreateUser } from "@/lib/auth/user";
import { getPublishedCases, getMonthlyUsage, getActiveSessionsByCase } from "@/lib/db/dashboard";
import { TopBar } from "@/components/dashboard/TopBar";
import { CaseGrid } from "@/components/dashboard/CaseGrid";
import { FREE_LIMIT, BETA_MODE } from "@/lib/plans";
import { FadeUp } from "@/components/dashboard/MotionWrappers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.casesPage");
  return { title: t("pageTitle") };
}

export default async function CasesPage() {
  const t = await getTranslations("dashboard.casesPage");
  const user = await getOrCreateUser();
  if (!user) redirect("/sign-in");

  const [cases, usage, activeSessions] = await Promise.all([
    getPublishedCases(),
    getMonthlyUsage(user.user_id),
    getActiveSessionsByCase(user.user_id),
  ]);

  const sessionsUsed = usage?.sessions_started ?? 0;
  const isFree = user.plan === "free";
  const limitReached = !BETA_MODE && isFree && sessionsUsed >= FREE_LIMIT;

  return (
    <>
      <TopBar title={t("pageTitle")} />
      <div className="p-6 md:p-10 max-w-[1400px] mx-auto w-full">
        {/* Header */}
        <FadeUp className="mb-8">
          <h1 className="text-2xl md:text-3xl font-extrabold text-[#1d3557] tracking-tight">
            {t("pageTitle")}
          </h1>
          <p className="text-[15px] text-[#94A3B8] mt-1">
            {limitReached
              ? t("subtitleLimitReached", { used: sessionsUsed, limit: FREE_LIMIT })
              : BETA_MODE
                ? t("subtitleBeta")
                : isFree
                  ? t("subtitleFree", { used: sessionsUsed, limit: FREE_LIMIT })
                  : t("subtitleDefault")}
          </p>
        </FadeUp>

        <FadeUp delay={0.15}>
          <CaseGrid cases={cases} limitReached={limitReached} activeSessions={activeSessions} />
        </FadeUp>
      </div>
    </>
  );
}
