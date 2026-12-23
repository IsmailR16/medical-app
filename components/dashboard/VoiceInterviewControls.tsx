"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AudioLines, LoaderCircle, Mic, MicOff, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import type { useVoiceInterview } from "@/hooks/useVoiceInterview";

export type VoiceInterview = ReturnType<typeof useVoiceInterview>;

interface Props {
  voice: VoiceInterview;
  disabled: boolean;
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
