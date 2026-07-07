"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { updateFeedbackStatus } from "@/app/(admin)/actions";

type Status = "new" | "in_progress" | "resolved";

const STATUS_OPTS: { id: Status; label: string; active: string }[] = [
  { id: "new", label: "Ny", active: "bg-amber-500 text-white border-amber-500" },
  { id: "in_progress", label: "Pågår", active: "bg-[#457b9d] text-white border-[#457b9d]" },
  { id: "resolved", label: "Löst", active: "bg-emerald-600 text-white border-emerald-600" },
];

export function FeedbackStatusControl({
  id,
  initialStatus,
  initialNotes,
}: {
  id: string;
  initialStatus: Status;
  initialNotes: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initialStatus);
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [pending, startTransition] = useTransition();
  const [dirty, setDirty] = useState(false);

  function save(nextStatus: Status) {
    startTransition(async () => {
      const res = await updateFeedbackStatus(id, nextStatus, notes.trim() || null);
      if (res.ok) {
        setStatus(nextStatus);
        setDirty(false);
        toast.success("Sparat");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div className="mt-3 pt-3 border-t border-[#1d3557]/[0.06]">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        {STATUS_OPTS.map((o) => (
          <button
            key={o.id}
            onClick={() => save(o.id)}
            disabled={pending}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-all duration-200 cursor-pointer disabled:opacity-50 ${
              status === o.id
                ? o.active
                : "bg-white text-[#64748B] border-[#1d3557]/[0.1] hover:border-[#1d3557]/[0.2]"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <textarea
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setDirty(true);
        }}
        placeholder="Interna anteckningar (valfritt)…"
        rows={2}
        maxLength={2000}
        className="w-full px-3 py-2 bg-[#F9FAFB] border border-[#1d3557]/[0.06] rounded-lg text-[12px] text-[#1d3557] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#457b9d]/40 resize-none"
      />
      {dirty && (
        <button
          onClick={() => save(status)}
          disabled={pending}
          className="mt-2 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#1d3557] text-white hover:bg-[#162a45] transition-colors cursor-pointer disabled:opacity-50"
        >
          {pending ? "Sparar…" : "Spara anteckning"}
        </button>
      )}
    </div>
  );
}
