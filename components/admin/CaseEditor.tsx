"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Save, Wand2 } from "lucide-react";
import { updateCase } from "@/app/(admin)/actions";

interface CaseEditorProps {
  caseId: string;
  initialTitle: string;
  initialDescription: string;
  initialPublished: boolean;
  initialSimulation: string;
  initialEvaluation: string;
}

export function CaseEditor({
  caseId,
  initialTitle,
  initialDescription,
  initialPublished,
  initialSimulation,
  initialEvaluation,
}: CaseEditorProps) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [isPublished, setIsPublished] = useState(initialPublished);
  const [simulation, setSimulation] = useState(initialSimulation);
  const [evaluation, setEvaluation] = useState(initialEvaluation);
  const [pending, startTransition] = useTransition();

  /** Pretty-print one of the JSON fields in place (best-effort). */
  function format(which: "sim" | "eval") {
    try {
      if (which === "sim") setSimulation(JSON.stringify(JSON.parse(simulation), null, 2));
      else setEvaluation(JSON.stringify(JSON.parse(evaluation), null, 2));
    } catch {
      toast.error(`Ogiltig JSON i ${which === "sim" ? "Simulation" : "Evaluation"}.`);
    }
  }

  function handleSave() {
    startTransition(async () => {
      const res = await updateCase(caseId, {
        title,
        description,
        simulationJson: simulation,
        evaluationJson: evaluation,
        isPublished,
      });
      if (res.ok) {
        toast.success("Fallet sparat");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div className="space-y-5">
      {/* Meta fields */}
      <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-5 space-y-4">
        <div>
          <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">Titel</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className="w-full px-3.5 py-2.5 bg-[#F9FAFB] border border-[#1d3557]/[0.06] rounded-xl text-[13px] text-[#1d3557] focus:outline-none focus:border-[#457b9d]/40"
          />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">Beskrivning</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={1000}
            className="w-full px-3.5 py-2.5 bg-[#F9FAFB] border border-[#1d3557]/[0.06] rounded-xl text-[13px] text-[#1d3557] focus:outline-none focus:border-[#457b9d]/40 resize-none"
          />
        </div>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isPublished}
            onChange={(e) => setIsPublished(e.target.checked)}
            className="w-4 h-4 accent-[#457b9d] cursor-pointer"
          />
          <span className="text-[13px] font-medium text-[#1d3557]">
            Publicerad (syns i fallbiblioteket)
          </span>
        </label>
      </div>

      {/* JSON editors */}
      <JsonField
        label="Simulation"
        hint="patient, opening_message, persona, clinical_data — det AI-patienten spelar upp"
        value={simulation}
        onChange={setSimulation}
        onFormat={() => format("sim")}
      />
      <JsonField
        label="Evaluation"
        hint="hidden_diagnosis, rubric, auto_fail_conditions — det bedömningen använder"
        value={evaluation}
        onChange={setEvaluation}
        onFormat={() => format("eval")}
      />

      {/* Save bar */}
      <div className="sticky bottom-0 bg-[#F9FAFB]/90 backdrop-blur-sm py-3 flex items-center justify-between gap-3 border-t border-[#1d3557]/[0.06]">
        <p className="text-[12px] text-[#94A3B8]">
          Sparning validerar JSON. Ändringar markerar fallet som <code>human_edited</code>.
        </p>
        <button
          onClick={handleSave}
          disabled={pending}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1d3557] text-white text-[13px] font-semibold rounded-xl hover:bg-[#162a45] active:scale-[0.98] transition-all duration-300 disabled:opacity-50 cursor-pointer shadow-[0_2px_8px_-2px_rgba(29,53,87,0.3)]"
        >
          <Save className="w-4 h-4" strokeWidth={1.5} />
          {pending ? "Sparar…" : "Spara fallet"}
        </button>
      </div>
    </div>
  );
}

function JsonField({
  label,
  hint,
  value,
  onChange,
  onFormat,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  onFormat: () => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[#1d3557]/[0.04]">
        <div>
          <h3 className="text-[14px] font-bold text-[#1d3557]">{label}</h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5">{hint}</p>
        </div>
        <button
          onClick={onFormat}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.12] transition-all cursor-pointer"
        >
          <Wand2 className="w-3.5 h-3.5" strokeWidth={1.5} />
          Formatera
        </button>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        className="w-full min-h-[420px] px-4 py-3 font-mono text-[12px] leading-relaxed text-[#1d3557] bg-white focus:outline-none resize-y [tab-size:2]"
      />
    </div>
  );
}
