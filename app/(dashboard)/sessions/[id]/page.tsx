import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { getSessionWithMessages } from "@/lib/db/dashboard";
import { TopBar } from "@/components/dashboard/TopBar";
import { ChatComposer } from "@/components/dashboard/ChatComposer";
import { SessionHeader } from "@/components/dashboard/SessionHeader";
import { InvestigationPanel } from "@/components/dashboard/InvestigationPanel";
import { SessionFeedback } from "@/components/dashboard/SessionFeedback";
import { CaseDisclaimerModal } from "@/components/dashboard/CaseDisclaimerModal";

export const metadata: Metadata = {
  title: "Session",
};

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
      <div className="w-full max-w-[1600px] mx-auto p-6 md:p-10">
        {/* Header with title, badges, and submit button */}
        <SessionHeader
          sessionId={session.id}
          title={session.case_title}
          specialty={session.case_specialty}
          status={session.status}
          description={session.case_description}
        />

        {/* 2-column layout: Chat (2/3) + Clinical Data (1/3) */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Chat Area */}
          <div className="lg:col-span-2 min-w-0">
            <ChatComposer
              sessionId={session.id}
              initialMessages={messages}
              sessionStatus={session.status}
            />
          </div>

          {/* Investigation Panel */}
          <div>
            <InvestigationPanel
              sessionId={session.id}
              orderables={session.orderables}
              sessionActive={session.status === "active"}
            />
          </div>
        </div>

        {/* Feedback link placed outside the sticky right column. Inside the
            column it would visually overlap the sticky InvestigationPanel on
            scroll/zoom (sibling-under-sticky stacking, not a bug in the link). */}
        <div className="mt-6 flex justify-end px-1">
          <SessionFeedback
            sessionId={session.id}
            caseTitle={session.case_title}
          />
        </div>
      </div>
    </>
  );
}
