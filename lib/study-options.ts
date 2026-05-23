/**
 * Delade alternativ för studieinformation (universitet + termin).
 * Används av både Inställningar-formuläret och onboarding (accept-terms),
 * samt server-side för att validera inkommande värden (whitelist).
 */

export const UNIVERSITIES = [
  "Karolinska Institutet",
  "Lunds universitet",
  "Göteborgs universitet",
  "Uppsala universitet",
  "Umeå universitet",
  "Linköpings universitet",
  "Örebro universitet",
  "Annat",
] as const;

export const STUDY_TERMS = [
  "Termin 1",
  "Termin 2",
  "Termin 3",
  "Termin 4",
  "Termin 5",
  "Termin 6",
  "Termin 7",
  "Termin 8",
  "Termin 9",
  "Termin 10",
  "Termin 11",
  "Termin 12",
  "Färdig / efter examen",
] as const;

/** Returnerar värdet endast om det finns i listan, annars null (whitelist). */
export function sanitizeUniversity(v: unknown): string | null {
  return typeof v === "string" && (UNIVERSITIES as readonly string[]).includes(v)
    ? v
    : null;
}

export function sanitizeStudyTerm(v: unknown): string | null {
  return typeof v === "string" && (STUDY_TERMS as readonly string[]).includes(v)
    ? v
    : null;
}
