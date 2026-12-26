"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AudioLines, LoaderCircle, Mic, MicOff, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import type { useVoiceInterview } from "@/hooks/useVoiceInterview";
import type { VoiceTiming } from "@/lib/voice/browser-call";

export type VoiceInterview = ReturnType<typeof useVoiceInterview>;

interface Props {
  voice: VoiceInterview;
  disabled: boolean;
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

// Keep the clock local to this strip so ticking does not redraw the interview.
export function VoiceCallTime({ timing, muted }: { timing: VoiceTiming; muted: boolean }) {
  const t = useTranslations("dashboard.voiceInterview");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((timing.deadline - now) / 1000));
  const idleLeft = Math.max(0, Math.ceil((timing.idleDeadline - now) / 1000));
  const warn = idleLeft <= 30 && idleLeft < left;
  return (
    <div className="shrink-0 border-b border-[#1d3557]/[0.06] bg-[#F9FAFB] text-xs text-[#435467]">
      <div className="flex flex-wrap items-center justify-between gap-1 px-6 py-2 tabular-nums">
        <span role="timer" className={left <= 30 ? "font-semibold text-amber-900" : "font-semibold text-[#1d3557]"}>
          {t("timeLeft", { time: clock(left) })}
        </span>
        {timing.remainingSeconds !== undefined && (
          <span>{t("monthlyAtStart", { time: clock(timing.remainingSeconds) })}</span>
        )}
      </div>
      {warn && (
        <div className="flex flex-wrap items-center gap-2 bg-amber-50 px-6 py-2 text-amber-900">
          <span role="status">{t(muted ? "idleMuted" : "idleWarning")}</span>
          <span role="timer" className="font-semibold tabular-nums">{clock(idleLeft)}</span>
        </div>
      )}
    </div>
  );
}

export function VoiceInterviewControls({ voice, disabled }: Props) {
  const t = useTranslations("dashboard.voiceInterview");
  const [confirm, setConfirm] = useState(false);

  if (voice.status === "idle") {
    return (
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" size="sm" disabled={disabled}>
            <AudioLines aria-hidden="true" />{t("open")}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("open")}</DialogTitle>
            <DialogDescription>{t("disclosure")}</DialogDescription>
          </DialogHeader>
          <p className="text-sm">{t("fictionalOnly")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(false)}>{t("useText")}</Button>
            <Button type="button" disabled={disabled} onClick={() => { setConfirm(false); void voice.start(); }}>
              <Mic aria-hidden="true" />{t("start")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (voice.status === "review" || voice.status === "unsaved") {
    return (
      <div className="flex flex-wrap gap-2">
        {voice.status === "unsaved" && (
          <Button type="button" variant="outline" size="sm" onClick={() => {
            if (window.confirm(t("discardConfirm"))) voice.discardDraft();
          }}>{t("discard")}</Button>
        )}
        <Button type="button" size="sm" onClick={() => void voice.retrySave()}>{t(voice.status === "review" ? "save" : "retrySave")}</Button>
      </div>
    );
  }

  if (voice.status === "saving" || voice.status === "stopping") {
    return <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {voice.status === "active" && (
        <Button type="button" size="sm" variant="outline" aria-pressed={voice.muted} onClick={voice.toggleMute}>
          {voice.muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
          {voice.muted ? t("unmute") : t("mute")}
        </Button>
      )}
      <Button type="button" size="sm" variant="outline" onClick={() => void voice.stop()}>
        <PhoneOff aria-hidden="true" />{voice.status === "connecting" ? t("cancel") : t("end")}
      </Button>
    </div>
  );
}
