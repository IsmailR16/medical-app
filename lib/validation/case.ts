import { z } from "zod";

/**
 * Validation for the two JSONB blocks of a case (simulation + evaluation).
 *
 * Deliberately lenient (admins edit raw JSON), but it DOES enforce the fields
 * the AI pipeline hard-depends on, so a bad edit can't silently break patient
 * chat or evaluation:
 *   - buildPatientSystemPrompt reads patient.{name,age,gender,background,medications}
 *     and opening_message  (lib/ai/patient.ts)
 *   - generateEvaluation reads evaluation.hidden_diagnosis + rubric
 *
 * Unknown/extra keys are NOT stripped: the action saves the originally-parsed
 * object, not the Zod output, so anything the pipeline reads dynamically
 * (persona.*, clinical_data.*, rubric item shapes) survives untouched.
 */

const recordSchema = z.record(z.string(), z.unknown());

const patientSchema = z.object({
  name: z.string().min(1, "patient.name saknas"),
  age: z.number("patient.age måste vara ett tal").int().min(0).max(120),
  gender: z.string().min(1, "patient.gender saknas"),
  background: z.string().min(1, "patient.background saknas"),
  medications: z.array(z.string(), "patient.medications måste vara en lista av strängar"),
});

export const simulationSchema = z.object({
  patient: patientSchema,
  speaker: z.object({
    role: z.enum(["patient", "mother", "father", "caregiver"]),
    gender: z.enum(["male", "female", "neutral"]).optional(),
    age: z.number().int().min(0).max(120).optional(),
    style: z.string().max(500).optional(),
  }).optional(),
  known_facts: z.record(z.string().min(1).max(100), z.union([
    z.string().max(500), z.number(), z.boolean(),
  ])).optional(),
  opening_message: z.string().min(1, "opening_message saknas"),
  persona: recordSchema.optional(),
  clinical_data: recordSchema.optional(),
});

export const evaluationSchema = z.object({
  hidden_diagnosis: z.string().min(1, "hidden_diagnosis saknas"),
  rubric: recordSchema.optional(),
  auto_fail_conditions: recordSchema.optional(),
});

function firstIssue(err: z.ZodError): string {
  const issue = err.issues[0];
  if (!issue) return "ogiltig struktur";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

export type CaseJsonResult =
  | { ok: true; simulation: unknown; evaluation: unknown }
  | { ok: false; error: string };

/**
 * Parse + validate the two raw JSON strings from the case editor. Returns the
 * originally-parsed objects (not the stripped Zod output) so nothing is lost.
 */
export function validateCaseJson(simulationRaw: string, evaluationRaw: string): CaseJsonResult {
  let simObj: unknown;
  let evalObj: unknown;

  try {
    simObj = JSON.parse(simulationRaw);
  } catch {
    return { ok: false, error: "Simulation: ogiltig JSON." };
  }
  try {
    evalObj = JSON.parse(evaluationRaw);
  } catch {
    return { ok: false, error: "Evaluation: ogiltig JSON." };
  }

  const s = simulationSchema.safeParse(simObj);
  if (!s.success) return { ok: false, error: `Simulation → ${firstIssue(s.error)}` };

  const e = evaluationSchema.safeParse(evalObj);
  if (!e.success) return { ok: false, error: `Evaluation → ${firstIssue(e.error)}` };

  return { ok: true, simulation: simObj, evaluation: evalObj };
}
