import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { getTranslations } from "next-intl/server";
import { getSessionWithMessages } from "@/lib/db/dashboard";
import { TopBar } from "@/components/dashboard/TopBar";
import { SessionInterview } from "@/components/dashboard/SessionInterview";
import { isVoicePilotEnabled } from "@/lib/voice/pilot";
import { InvestigationPanel } from "@/components/dashboard/InvestigationPanel";
import { SessionFeedback } from "@/components/dashboard/SessionFeedback";
import { CaseDisclaimerModal } from "@/components/dashboard/CaseDisclaimerModal";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.sessionHeader");
  return { title: t("pageTitle") };
}

interface SessionPageProps {
  params: Promise<{ id: string }>;
}

export default async function SessionPage({ params }: SessionPageProps) {
  const { id: sessionId } = await params;

  const { userId } = await auth();
  if (!userId) redirect("/sign-in");

  const result = await getSessionWithMessages(sessionId, userId);
  if (!result) notFound();

  const { session, messages } = result;

  return (
    <>
      <CaseDisclaimerModal />
      <TopBar title={session.case_title} />
      <SessionInterview
        key={session.id}
        sessionId={session.id}
        title={session.case_title}
        specialty={session.case_specialty}
        description={session.case_description}
        status={session.status}
        initialMessages={messages}
        voiceEnabled={isVoicePilotEnabled(userId)}
        investigations={<InvestigationPanel sessionId={session.id} orderables={session.orderables} sessionActive={session.status === "active"} />}
        feedback={<SessionFeedback sessionId={session.id} caseTitle={session.case_title} />}
      />
    </>
  );
}
