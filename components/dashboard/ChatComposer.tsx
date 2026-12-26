"use client";

import { useRef, useState, useCallback, useEffect, type Dispatch, type SetStateAction } from "react";
import toast from "react-hot-toast";
import { useLocale, useTranslations } from "next-intl";

import { Send } from "lucide-react";
import { ChatBubble } from "@/components/dashboard/ChatBubble";
import { VoiceCallTime, VoiceInterviewControls, type VoiceInterview } from "./VoiceInterviewControls";
import type { MessageRow } from "@/lib/db/dashboard";

interface ChatComposerProps {
  sessionId: string;
  messages: MessageRow[];
  setMessages: Dispatch<SetStateAction<MessageRow[]>>;
  voice?: VoiceInterview;
  sessionStatus: string;
}

export function ChatComposer({
  sessionId,
  messages,
  setMessages,
  voice,
  sessionStatus,
}: ChatComposerProps) {
  const t = useTranslations("dashboard.chatComposer");
  const tVoice = useTranslations("dashboard.voiceInterview");
  const locale = useLocale();
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const isActive = sessionStatus === "active";
  const voiceBusy = !!voice && voice.status !== "idle";
  const lastMessageId = messages.at(-1)?.id;
  const lastSpokenText = voice?.turns.at(-1)?.content;

  // Auto-grow the textarea with content up to a max, then scroll internally
  // (WhatsApp-style). Recomputed whenever `input` changes, incl. after a send
  // clears it (resets back to one line).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [input]);

  // Auto-scroll on new messages
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: voiceBusy ? "auto" : "smooth",
    });
  }, [lastMessageId, lastSpokenText, voiceBusy]);

  const sendMessage = useCallback(async () => {
    const content = input.trim();
    if (!content || sending || !isActive || voiceBusy) return;

    setSending(true);
    setInput("");

    // Optimistic user message
    const tempId = `temp-${Date.now()}`;
    const userMsg: MessageRow = {
      id: tempId,
      role: "user",
      content,
      clinical_data_type: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const res = await fetch(`/api/sessions/${sessionId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? t("genericError"));
      }

      const data = await res.json();

      if (data.blocked) {
        // Strong-block: user message was rejected. Remove our optimistic
        // user bubble and append the system warning instead.
        setMessages((prev) =>
          prev
            .filter((m) => m.id !== tempId)
            .concat({
              id: data.message.id,
              role: data.message.role,
              content: data.message.content,
              clinical_data_type: null,
              created_at: data.message.created_at,
            })
        );
      } else {
        // Weak detection or none: append system warning (if any) + assistant.
        const newMessages: MessageRow[] = [];
        if (data.systemMessage) {
          newMessages.push({
            id: data.systemMessage.id,
            role: data.systemMessage.role,
            content: data.systemMessage.content,
            clinical_data_type: null,
            created_at: data.systemMessage.created_at,
          });
        }
        newMessages.push({
          id: data.message.id,
          role: data.message.role,
          content: data.message.content,
          clinical_data_type: null,
          created_at: data.message.created_at,
        });
        setMessages((prev) => [...prev, ...newMessages]);
      }
    } catch (err) {
      // Remove optimistic message on failure
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(
        err instanceof Error ? err.message : t("sendFailedError")
      );
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }, [input, sending, isActive, sessionId, setMessages, t, voiceBusy]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] h-[600px] lg:h-full flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d3557]/[0.04] px-6 py-4">
        <h2 className="text-[15px] font-bold text-[#1d3557] tracking-tight">{t("interviewHeading")}</h2>
        {voice && <VoiceInterviewControls voice={voice} disabled={sending} />}
      </div>
      {voice?.error && <p role="alert" className="px-6 py-2 bg-amber-50 text-sm text-amber-900">{voice.error}</p>}
      {voice?.status === "active" && voice.timing && <VoiceCallTime timing={voice.timing} muted={voice.muted} />}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Messages */}
        <div ref={scrollRef} className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-6">
          <div className="space-y-0">
            {messages.map((msg) => (
              <ChatBubble
                key={msg.id}
                content={msg.content}
                role={msg.role as "user" | "assistant" | "system"}
                timestamp={new Date(msg.created_at).toLocaleTimeString(locale === "sv" ? "sv-SE" : "en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              />
            ))}
            {voice?.turns.map((turn) => (
              <div key={turn.id}>
                <div id={`voice-${turn.id}`}><ChatBubble role={turn.role} content={turn.content} /></div>
                {voice.status === "review" && (
                  <label className="mb-4 -mt-2 flex items-center gap-2 text-xs text-[#435467]">
                    <input type="checkbox" aria-describedby={`voice-${turn.id}`} checked={!voice.omitted.includes(turn.id)} onChange={() => voice.toggleTurn(turn.id)} />
                    {tVoice("include")}
                  </label>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex justify-start mb-4" role="status" aria-live="polite">
                <div className="w-7 h-7 rounded-lg bg-[#457b9d]/10 flex items-center justify-center flex-shrink-0 mr-2.5 mt-0.5">
                  <span className="w-3.5 h-3.5 text-[#457b9d]" />
                </div>
                <div className="bg-white border border-[#1d3557]/[0.04] rounded-2xl rounded-tl-md px-4 py-3 text-[13px] text-[#94A3B8] flex items-center gap-2 shadow-[0_1px_2px_rgba(29,53,87,0.03)]">
                  <span>{t("patientTyping")}</span>
                  <span className="flex items-center gap-0.5" aria-hidden="true">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#457b9d] animate-bounce [animation-delay:0ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#457b9d] animate-bounce [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#457b9d] animate-bounce [animation-delay:300ms]" />
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Input */}
        {isActive && voiceBusy && voice ? (
          <div role="status" className="border-t bg-[#F9FAFB] px-5 py-3 text-center text-sm text-[#435467]">
            {voice.status === "active" ? tVoice(voice.muted ? "muted" : "listening") :
              voice.status === "connecting" ? tVoice("connecting") :
              voice.status === "review" ? tVoice("review") :
              voice.status === "unsaved" ? tVoice("unsaved") : tVoice(voice.status === "saving" ? "saving" : "finishing")}
          </div>
        ) : isActive ? (
          <div className="border-t border-[#1d3557]/[0.04] p-4 bg-white">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t("inputPlaceholder")}
                maxLength={500}
                autoFocus
                aria-label={t("messageLabel")}
                className="flex-1 resize-none overflow-y-auto max-h-[132px] px-4 py-2.5 bg-[#F9FAFB] border border-[#1d3557]/[0.06] rounded-xl text-[13px] leading-relaxed text-[#1d3557] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#457b9d]/40 focus:shadow-[0_0_0_3px_rgba(69,123,157,0.08)] transition-[border,box-shadow] duration-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              />
              <button
                onClick={sendMessage}
                disabled={sending || !input.trim()}
                aria-label={t("send")}
                className="px-4 py-2.5 bg-[#457b9d] text-white rounded-xl text-[13px] font-semibold transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#3a6781] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed shadow-[0_2px_8px_-2px_rgba(69,123,157,0.3)] flex items-center gap-1.5 cursor-pointer"
              >
                {t("send")}
                <Send className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[#94A3B8] text-center">
              {t("disclaimer")}
            </p>
          </div>
        ) : (
          <div className="border-t border-[#1d3557]/[0.04] p-4 text-center text-[13px] text-[#94A3B8]">
            {t("sessionEnded")}
          </div>
        )}
      </div>
    </div>
  );
}
