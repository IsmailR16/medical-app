"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { FeedbackModal } from "./FeedbackModal";

interface SessionFeedbackProps {
  sessionId: string;
  caseTitle: string;
}

/**
 * Low-emphasis feedback entry point under the investigation panel on the
 * session page. Stays in the background so it doesn't compete with the
 * clinical task, but is always reachable while practicing. Opens the shared
 * FeedbackModal pre-filled with the case/session so beta feedback about a
 * specific case is traceable in the feedback email.
 */
export function SessionFeedback({ sessionId, caseTitle }: SessionFeedbackProps) {
  const t = useTranslations("dashboard.sessionFeedback");
  const [open, setOpen] = useState(false);

  const context = `[Session] ${caseTitle} - session ${sessionId}`;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="group inline-flex items-center gap-1.5 px-1 text-[12px] text-[#94A3B8] hover:text-[#1d3557] transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer"
      >
        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
        {t("cta")}
      </button>

      <FeedbackModal
        open={open}
        onClose={() => setOpen(false)}
        context={context}
        sessionId={sessionId}
        placeholder={t("placeholder")}
        title={t("title")}
        description={t("description")}
      />
    </>
  );
}
