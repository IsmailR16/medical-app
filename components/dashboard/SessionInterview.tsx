"use client";

import { useCallback, useState, type ReactNode } from "react";
import { useVoiceInterview } from "@/hooks/useVoiceInterview";
import type { MessageRow } from "@/lib/db/dashboard";
import { ChatComposer } from "./ChatComposer";
import { SessionHeader } from "./SessionHeader";

interface SessionInterviewProps {
  sessionId: string;
  title: string;
  specialty: string;
  description: string;
  status: string;
  initialMessages: MessageRow[];
  voiceEnabled: boolean;
  investigations: ReactNode;
  feedback: ReactNode;
}

export function SessionInterview({
  sessionId, title, specialty, description, status, initialMessages, voiceEnabled,
  investigations, feedback,
}: SessionInterviewProps) {
  const [messages, setMessages] = useState(initialMessages);
  const appendSaved = useCallback((rows: MessageRow[]) => {
    setMessages((current) => {
      const known = new Set(current.map((row) => row.id));
      return [...current, ...rows.filter((row) => !known.has(row.id))];
    });
  }, []);
  const canSpeak = voiceEnabled && status === "active";
  const voice = useVoiceInterview(sessionId, appendSaved, canSpeak);
  const finishVoice = voice.status === "review" || voice.status === "unsaved" ? voice.retrySave : voice.stop;

  return (
    <div className="w-full max-w-[1600px] mx-auto p-6 md:p-8 lg:p-6 flex flex-col lg:h-[100dvh] lg:overflow-hidden">
      <div className="shrink-0">
        <SessionHeader
          sessionId={sessionId} title={title} specialty={specialty} description={description} status={status}
          beforeAssessment={canSpeak && voice.status !== "idle" ? finishVoice : undefined}
        />
      </div>
      <div className="grid lg:grid-cols-3 gap-6 lg:flex-1 lg:min-h-0">
        <div className="lg:col-span-2 min-w-0 lg:h-full lg:min-h-0">
          <ChatComposer
            sessionId={sessionId} sessionStatus={status} messages={messages} setMessages={setMessages}
            voice={canSpeak ? voice : undefined}
          />
        </div>
        <div className="lg:h-full lg:min-h-0">{investigations}</div>
      </div>
      <div className="mt-4 lg:mt-3 flex justify-end px-1 shrink-0">{feedback}</div>
    </div>
  );
}
