import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getAdminCase } from "@/lib/db/admin";
import { CaseEditor } from "@/components/admin/CaseEditor";
import { fmtDateTime } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Redigera fall" };
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminCaseEditPage({ params }: PageProps) {
  const { id } = await params;
  const c = await getAdminCase(id);
  if (!c) notFound();

  const simulationJson = JSON.stringify(c.simulation ?? {}, null, 2);
  const evaluationJson = JSON.stringify(c.evaluation ?? {}, null, 2);

  return (
    <div className="p-5 md:p-8 max-w-[1000px] mx-auto">
      <Link
        href="/admin/cases"
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#457b9d] hover:text-[#3a6781] transition-colors mb-4"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
        Tillbaka till fall
      </Link>

      <div className="mb-5">
        <h1 className="text-2xl font-extrabold text-[#1d3557] tracking-tight">{c.title}</h1>
        <p className="text-[13px] text-[#94A3B8] mt-1">
          {c.specialty} · {c.clinical_setting} · källa: {c.source_type}
          {c.generated_by ? ` (${c.generated_by})` : ""} · uppdaterad {fmtDateTime(c.updated_at)}
        </p>
      </div>

      <CaseEditor
        caseId={c.id}
        initialTitle={c.title}
        initialDescription={c.description}
        initialPublished={c.is_published}
        initialSimulation={simulationJson}
        initialEvaluation={evaluationJson}
      />
    </div>
  );
}
