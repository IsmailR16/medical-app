"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MessageRow } from "@/lib/db/dashboard";
import { detectRealPatientData } from "@/lib/safety/real-patient-detection";
import { BrowserVoiceCall, type VoiceTiming } from "@/lib/voice/browser-call";
import type { VoiceTurn } from "@/lib/voice/transcript";

type Status = "idle" | "connecting" | "active" | "stopping" | "review" | "saving" | "unsaved";
interface Draft { token: string; turns: VoiceTurn[]; omitted: string[]; attempted: boolean }

export function useVoiceInterview(sessionId: string, onSaved: (messages: MessageRow[]) => void, enabled: boolean) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [timing, setTiming] = useState<VoiceTiming>();
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [omitted, setOmitted] = useState<string[]>([]);
  const call = useRef<BrowserVoiceCall | null>(null);
  const draft = useRef<Draft | null>(null);
  const mounted = useRef(false);
  const stopping = useRef<Promise<boolean> | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  const url = "/api/sessions/" + encodeURIComponent(sessionId) + "/voice";
  const storageKey = "voice-review:" + sessionId;

  const remember = useCallback((value: Draft | null) => {
    draft.current = value;
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* In private browsing, the open tab can still review and retry. */ }
  }, [storageKey]);

  const capture = useCallback((current: BrowserVoiceCall) => {
    const spoken = current.turns(true);
    const safeTurns = spoken.filter((turn) => detectRealPatientData(turn.content).level !== "strong");
    if (safeTurns.length < spoken.length && mounted.current) setError("En replik med möjliga personuppgifter utelämnades.");
    if (!current.token || !safeTurns.length) return null;
    return { token: current.token, turns: safeTurns, omitted: [], attempted: false };
  }, []);

  const stop = useCallback((): Promise<boolean> => {
    if (stopping.current) return stopping.current;
    const current = call.current;
    if (!current) return Promise.resolve(!draft.current);
    setStatus("stopping");
    stopping.current = (async () => {
      try { await current.close(); }
      catch { if (mounted.current) setError("Anslutningen bröts innan rösttjänsten bekräftade avslut."); }
      const review = capture(current);
      remember(review);
      call.current = null;
      stopping.current = null;
      if (mounted.current) {
        setTurns(review?.turns ?? []);
        setMuted(false);
        setTiming(undefined);
        setStatus(review ? "review" : "idle");
      }
      return !review;
    })();
    return stopping.current;
  }, [capture, remember]);

  const start = useCallback(async () => {
    if (!enabled || call.current || draft.current || stopping.current || saving.current) return;
    setError(null);
    setOmitted([]);
    setTurns([]);
    setMuted(false);
    setStatus("connecting");
    const current = new BrowserVoiceCall(url,
      () => {
        if (!mounted.current || call.current !== current) return;
        setTurns(current.turns());
        setTiming(current.timing);
      },
      () => {
        if (!mounted.current || call.current !== current) return;
        setTiming(current.timing);
        setStatus("active");
      },
      (message?: string) => {
        if (call.current !== current || !mounted.current) return;
        if (message) setError(message);
        void stop();
      },
    );
    call.current = current;
    try { await current.start(); }
    catch (cause) {
      if (call.current !== current || !mounted.current || stopping.current) return;
      setError(cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "Mikrofonåtkomst nekades. Tillåt mikrofonen i webbläsaren för att prova igen."
        : cause instanceof DOMException && cause.name === "NotFoundError"
          ? "Ingen mikrofon hittades. Anslut en mikrofon eller fortsätt skriva."
          : cause instanceof Error ? cause.message : "Röstsamtalet kunde inte starta.");
      await stop();
    }
  }, [enabled, url, stop]);

  const retrySave = useCallback((): Promise<boolean> => {
    if (saving.current) return saving.current;
    const review = draft.current;
    if (!review) return Promise.resolve(true);
    const selected = review.turns.filter((t) => !review.omitted.includes(t.id));
    setStatus("saving");
    remember({ ...review, attempted: true });
    const task = async () => {
      try {
        if (selected.length) {
          const response = await fetch(url + "/transcript", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ voiceToken: review.token, turns: selected.map((t, sequence) => ({
              sequence, role: t.role, content: t.content, offsetMs: t.offsetMs,
            })) }), signal: AbortSignal.timeout(20_000),
          });
          const body = await response.json().catch(() => null);
          if (!response.ok || !Array.isArray(body?.messages)) {
            if (response.status === 400 || response.status === 413) remember({ ...review, attempted: false });
            throw new Error(body?.error ?? "Kunde inte spara röstutskriften.");
          }
          if (mounted.current) onSaved(body.messages);
        }
        remember(null);
        if (mounted.current) { setTurns([]); setOmitted([]); setStatus("idle"); setError(null); }
        return true;
      } catch (cause) {
        if (mounted.current) {
          setError(cause instanceof Error ? cause.message : "Utskriften kunde inte sparas.");
          setStatus(draft.current?.attempted ? "unsaved" : "review");
        }
        return false;
      }
    };
    saving.current = task().finally(() => { saving.current = null; });
    return saving.current;
  }, [onSaved, remember, url]);

  function toggleTurn(id: string) {
    const value = draft.current;
    if (!value || value.attempted) return;
    const next = value.omitted.includes(id) ? value.omitted.filter((x) => x !== id) : [...value.omitted, id];
    remember({ ...value, omitted: next });
    setOmitted(next);
  }

  function discardDraft() {
    if (call.current || saving.current) return;
    remember(null);
    setTurns([]);
    setOmitted([]);
    setError(null);
    setStatus("idle");
  }

  function toggleMute() {
    if (!call.current) return;
    call.current.setMuted(!muted);
    setMuted(!muted);
  }

  useEffect(() => {
    if (!enabled) return;
    mounted.current = true;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const value = JSON.parse(raw) as Draft;
        if (value.token && Array.isArray(value.turns) && Array.isArray(value.omitted)) {
          draft.current = value;
          setTurns(value.turns);
          setOmitted(value.omitted);
          setStatus(value.attempted ? "unsaved" : "review");
        }
      }
    } catch { /* No recoverable draft in this tab. */ }
    function leave() {
      const current = call.current;
      if (!current) return;
      remember(capture(current));
      current.abandon();
    }
    function beforeUnload(e: BeforeUnloadEvent) {
      if (call.current || draft.current) e.preventDefault();
    }
    window.addEventListener("pagehide", leave);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("beforeunload", beforeUnload);
      leave();
    };
  }, [enabled, storageKey, capture, remember]);

  return { status, error, turns, omitted, muted, timing, start, stop, toggleMute, toggleTurn, retrySave, discardDraft };
}
