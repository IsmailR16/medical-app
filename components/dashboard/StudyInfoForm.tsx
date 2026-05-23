"use client";

import { useState, useRef } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { UNIVERSITIES, STUDY_TERMS } from "@/lib/study-options";

interface StudyInfoFormProps {
  initialUniversity: string;
  initialTerm: string;
}

const selectClass =
  "w-full px-4 py-3 bg-[#F9FAFB] border border-[#1d3557]/[0.06] rounded-xl text-[13px] font-medium text-[#1d3557] focus:outline-none focus:border-[#457b9d]/40 focus:shadow-[0_0_0_3px_rgba(69,123,157,0.08)] transition-all duration-300 appearance-none cursor-pointer";

/** Editable study info (university + term). Persists via PATCH /api/users/me. */
export function StudyInfoForm({ initialUniversity, initialTerm }: StudyInfoFormProps) {
  const [university, setUniversity] = useState(initialUniversity);
  const [term, setTerm] = useState(initialTerm);
  // Baseline to detect unsaved changes; updated after a successful save.
  const [savedUniversity, setSavedUniversity] = useState(initialUniversity);
  const [savedTerm, setSavedTerm] = useState(initialTerm);
  const [saving, setSaving] = useState(false);
  const inflightRef = useRef(false);

  const dirty = university !== savedUniversity || term !== savedTerm;

  async function save() {
    if (inflightRef.current || !dirty) return;
    inflightRef.current = true;
    setSaving(true);
    const toastId = toast.loading("Sparar...");
    try {
      const res = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          university: university || null,
          study_term: term || null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? "Kunde inte spara.");
      }
      toast.success("Studieinformation sparad.", { id: toastId });
      setSavedUniversity(university);
      setSavedTerm(term);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Något gick fel.", {
        id: toastId,
      });
    } finally {
      inflightRef.current = false;
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label className="block text-[10px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1.5">
            Universitet
          </label>
          <select
            value={university}
            onChange={(e) => setUniversity(e.target.value)}
            disabled={saving}
            className={selectClass}
          >
            <option value="">Välj universitet…</option>
            {UNIVERSITIES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1.5">
            Termin
          </label>
          <select
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            disabled={saving}
            className={selectClass}
          >
            <option value="">Välj termin…</option>
            {STUDY_TERMS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-5">
        <button
          onClick={save}
          disabled={saving || !dirty}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#457b9d] text-white text-[13px] font-semibold rounded-xl transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#3a6781] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_2px_8px_-2px_rgba(69,123,157,0.3)] cursor-pointer"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              Sparar...
            </>
          ) : (
            "Spara"
          )}
        </button>
      </div>
    </div>
  );
}
