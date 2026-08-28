import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { getTranslations } from "next-intl/server";
import { getSessionWithMessages } from "@/lib/db/dashboard";
import { TopBar } from "@/components/dashboard/TopBar";
import { ChatComposer } from "@/components/dashboard/ChatComposer";
import { SessionHeader } from "@/components/dashboard/SessionHeader";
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
      {/* On lg+ the page is locked to the viewport height so the whole chat
          fits at 100% zoom — only the message history and investigation list
          scroll internally. Below lg it falls back to normal page scroll. */}
      <div className="w-full max-w-[1600px] mx-auto p-6 md:p-8 lg:p-6 flex flex-col lg:h-[100dvh] lg:overflow-hidden">
        {/* Header with title, badges, and submit button */}
        <div className="shrink-0">
          <SessionHeader
            sessionId={session.id}
            title={session.case_title}
            specialty={session.case_specialty}
            status={session.status}
            description={session.case_description}
          />
        </div>

        {/* 2-column layout: Chat (2/3) + Clinical Data (1/3) */}
        <div className="grid lg:grid-cols-3 gap-6 lg:flex-1 lg:min-h-0">
          {/* Chat Area */}
          <div className="lg:col-span-2 min-w-0 lg:h-full lg:min-h-0">
            <ChatComposer
              sessionId={session.id}
              initialMessages={messages}
              sessionStatus={session.status}
            />
          </div>

          {/* Investigation Panel */}
          <div className="lg:h-full lg:min-h-0">
            <InvestigationPanel
              sessionId={session.id}
              orderables={session.orderables}
              sessionActive={session.status === "active"}
            />
          </div>
        </div>

        {/* Feedback link — own shrink-0 row so it stays visible at the bottom
            without overlapping the (now non-sticky) investigation panel. */}
        <div className="mt-4 lg:mt-3 flex justify-end px-1 shrink-0">
          <SessionFeedback
            sessionId={session.id}
            caseTitle={session.case_title}
          />
        </div>
      </div>
    </>
  );
}
