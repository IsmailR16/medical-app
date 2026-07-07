"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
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
  const [open, setOpen] = useState(false);

  const context = `[Session] ${caseTitle} - session ${sessionId}`;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="group inline-flex items-center gap-1.5 px-1 text-[12px] text-[#94A3B8] hover:text-[#1d3557] transition-colors duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] cursor-pointer"
      >
        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
        Lämna återkoppling om det här caset
      </button>

      <FeedbackModal
        open={open}
        onClose={() => setOpen(false)}
        context={context}
        sessionId={sessionId}
        placeholder="Vad fungerade bra eller dåligt i det här caset? Var patienten realistisk?"
        title="Återkoppling på caset"
        description="Berätta vad som funkade, vad som kändes orealistiskt eller vad du saknade i det här caset."
      />
    </>
  );
}
