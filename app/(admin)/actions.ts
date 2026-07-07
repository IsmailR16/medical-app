"use server";

import { revalidateTag } from "next/cache";
import { getAdminUserId } from "@/lib/auth/admin";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { validateCaseJson } from "@/lib/validation/case";
import type { Grade } from "@/lib/ai/patient";

export type ActionResult = { ok: true } | { ok: false; error: string };

const GRADES: Grade[] = ["Excellent", "Good Pass", "Clear Pass", "Borderline", "Clear Fail"];

/* ------------------------------------------------------------------ */
/*  Feedback triage                                                    */
/* ------------------------------------------------------------------ */

export async function updateFeedbackStatus(
  id: string,
  status: "new" | "in_progress" | "resolved",
  adminNotes: string | null
): Promise<ActionResult> {
  const admin = await getAdminUserId();
  if (!admin) return { ok: false, error: "Ej behörig." };
  if (!["new", "in_progress", "resolved"].includes(status)) {
    return { ok: false, error: "Ogiltig status." };
  }

  const sb = createServiceRoleClient();
  const { error } = await sb
    .from("feedback")
    .update({
      status,
      admin_notes: adminNotes ? adminNotes.slice(0, 2000) : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) {
    console.error("updateFeedbackStatus failed:", error);
    return { ok: false, error: "Kunde inte spara." };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Cases                                                              */
/* ------------------------------------------------------------------ */

export async function toggleCasePublished(
  caseId: string,
  next: boolean
): Promise<ActionResult> {
  const admin = await getAdminUserId();
  if (!admin) return { ok: false, error: "Ej behörig." };

  const sb = createServiceRoleClient();
  const { error } = await sb
    .from("cases")
    .update({ is_published: next, updated_at: new Date().toISOString() })
    .eq("id", caseId);

  if (error) {
    console.error("toggleCasePublished failed:", error);
    return { ok: false, error: "Kunde inte uppdatera publiceringsstatus." };
  }
  // Student-facing case library is cached under the "cases" tag.
  revalidateTag("cases", "default");
  return { ok: true };
}

export interface UpdateCaseInput {
  title: string;
  description: string;
  simulationJson: string;
  evaluationJson: string;
  isPublished: boolean;
}

export async function updateCase(
  caseId: string,
  input: UpdateCaseInput
): Promise<ActionResult> {
  const admin = await getAdminUserId();
  if (!admin) return { ok: false, error: "Ej behörig." };

  const title = input.title.trim();
  const description = input.description.trim();
  if (!title) return { ok: false, error: "Titel krävs." };
  if (!description) return { ok: false, error: "Beskrivning krävs." };

  const parsed = validateCaseJson(input.simulationJson, input.evaluationJson);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const sb = createServiceRoleClient();
  const { error } = await sb
    .from("cases")
    .update({
      title,
      description,
      simulation: parsed.simulation,
      evaluation: parsed.evaluation,
      is_published: input.isPublished,
      // A human touched this case — mark provenance so it's not treated as
      // pristine AI output (the schema already anticipates this value).
      source_type: "human_edited",
      updated_at: new Date().toISOString(),
    })
    .eq("id", caseId);

  if (error) {
    console.error("updateCase failed:", error);
    return { ok: false, error: "Kunde inte spara fallet." };
  }
  revalidateTag("cases", "default");
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Evaluation override (with audit trail)                             */
/* ------------------------------------------------------------------ */

export interface OverrideEvaluationInput {
  total_score: number;
  grade: Grade;
  diagnosis_correct: boolean;
  summary: string;
  strengths: string[];
  improvements: string[];
  /** Optional raw JSON for rubric_scores; omit/empty to keep the existing value. */
  rubricScoresRaw?: string;
  adminNote: string;
}

export async function overrideEvaluation(
  evalId: string,
  input: OverrideEvaluationInput
): Promise<ActionResult> {
  const admin = await getAdminUserId();
  if (!admin) return { ok: false, error: "Ej behörig." };

  // Validate score + grade
  const score = Number(input.total_score);
  if (!Number.isFinite(score) || score < 0 || score > 1) {
    return { ok: false, error: "Poäng måste vara mellan 0 och 1." };
  }
  if (!GRADES.includes(input.grade)) {
    return { ok: false, error: "Ogiltigt betyg." };
  }

  const sb = createServiceRoleClient();
  const { data: ev } = await sb
    .from("evaluations")
    .select(
      "id, user_id, session_id, total_score, grade, rubric_scores, auto_fail_triggered, summary, strengths, improvements, diagnosis_correct, unnecessary_orders, original_snapshot"
    )
    .eq("id", evalId)
    .single();

  if (!ev) return { ok: false, error: "Utvärderingen hittades inte." };

  // Optional rubric_scores override
  let rubricScores = ev.rubric_scores;
  if (input.rubricScoresRaw && input.rubricScoresRaw.trim()) {
    try {
      const parsed = JSON.parse(input.rubricScoresRaw);
      if (!Array.isArray(parsed)) {
        return { ok: false, error: "rubric_scores måste vara en JSON-array." };
      }
      rubricScores = parsed;
    } catch {
      return { ok: false, error: "rubric_scores: ogiltig JSON." };
    }
  }

  // Audit: snapshot the pre-edit state exactly once (first override wins as the
  // "original AI assessment"). Keeps the AI's calibration data even after edits.
  const originalSnapshot =
    ev.original_snapshot ?? {
      total_score: ev.total_score,
      grade: ev.grade,
      rubric_scores: ev.rubric_scores,
      auto_fail_triggered: ev.auto_fail_triggered,
      summary: ev.summary,
      strengths: ev.strengths,
      improvements: ev.improvements,
      diagnosis_correct: ev.diagnosis_correct,
      unnecessary_orders: ev.unnecessary_orders,
    };

  const { error } = await sb
    .from("evaluations")
    .update({
      total_score: Number(score.toFixed(3)),
      grade: input.grade,
      rubric_scores: rubricScores,
      summary: input.summary.slice(0, 4000),
      strengths: input.strengths.map((s) => s.slice(0, 500)).filter(Boolean),
      improvements: input.improvements.map((s) => s.slice(0, 500)).filter(Boolean),
      diagnosis_correct: input.diagnosis_correct,
      original_snapshot: originalSnapshot,
      edited_by: admin,
      edited_at: new Date().toISOString(),
      admin_note: input.adminNote ? input.adminNote.slice(0, 2000) : null,
    })
    .eq("id", evalId);

  if (error) {
    console.error("overrideEvaluation failed:", error);
    return { ok: false, error: "Kunde inte spara ändringen." };
  }

  // Bust the student-facing caches so the corrected grade shows immediately.
  revalidateTag(`evaluations-${ev.user_id}`, "default");
  revalidateTag(`evaluation-${ev.session_id}`, "default");
  return { ok: true };
}
