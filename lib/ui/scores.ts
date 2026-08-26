// Grade band labels. Kept local (not imported from the server-only patient.ts)
// so this module stays safe to use anywhere.
export type Grade = "Excellent" | "Good Pass" | "Clear Pass" | "Borderline" | "Clear Fail";

/**
 * Map a 0-100 average percentage to the same 5-band grade scoreToGrade
 * (lib/ai/patient.ts) assigns individual evaluations, for displaying an
 * aggregate (e.g. "average grade across sessions") without a numeric score.
 * Thresholds mirror scoreToGrade's 0.60/0.40/0.30/0.20 exactly.
 */
export function pctToGrade(pct: number): Grade {
  if (pct >= 60) return "Excellent";
  if (pct >= 40) return "Good Pass";
  if (pct >= 30) return "Clear Pass";
  if (pct >= 20) return "Borderline";
  return "Clear Fail";
}

export type ScoreTier = "excellent" | "good" | "pass" | "borderline" | "poor";

// Percentage tiers aligned 1:1 with the grade bands in scoreToGrade
// (lib/ai/patient.ts): ≥70 / ≥60 / ≥50 / ≥30 / <30. Used for per-area scores
// (which have no grade, just a %), so the same percentage always shows the
// same colour whether it's an area score or the overall grade.
export function getScoreTier(score: number): ScoreTier {
  if (score >= 70) return "excellent";
  if (score >= 60) return "good";
  if (score >= 50) return "pass";
  if (score >= 30) return "borderline";
  return "poor";
}

const TEXT_COLOR: Record<ScoreTier, string> = {
  excellent: "text-emerald-600",
  good: "text-[#457b9d]",
  pass: "text-amber-600",
  borderline: "text-orange-600",
  poor: "text-rose-600",
};

const CIRCLE_STYLE: Record<ScoreTier, string> = {
  excellent: "text-emerald-600 bg-emerald-50 border-emerald-200",
  good: "text-[#457b9d] bg-[#457b9d]/[0.08] border-[#457b9d]/20",
  pass: "text-amber-600 bg-amber-50 border-amber-200",
  borderline: "text-orange-600 bg-orange-50 border-orange-200",
  poor: "text-rose-600 bg-rose-50 border-rose-200",
};

const BADGE_STYLE: Record<ScoreTier, string> = {
  excellent: "bg-emerald-50 text-emerald-700 border-emerald-200/50",
  good: "bg-[#457b9d]/[0.08] text-[#457b9d] border-[#457b9d]/20",
  pass: "bg-amber-50 text-amber-700 border-amber-200/50",
  borderline: "bg-orange-50 text-orange-700 border-orange-200/50",
  poor: "bg-rose-50 text-rose-700 border-rose-200/50",
};

const BAR_COLOR: Record<ScoreTier, string> = {
  excellent: "bg-emerald-500",
  good: "bg-[#457b9d]",
  pass: "bg-amber-500",
  borderline: "bg-orange-500",
  poor: "bg-rose-500",
};

const LABEL: Record<ScoreTier, string> = {
  excellent: "Utmärkt",
  good: "Bra",
  pass: "Godkänt",
  borderline: "Gränsfall",
  poor: "Behöver förbättring",
};

export const getScoreTextColor = (score: number) => TEXT_COLOR[getScoreTier(score)];
export const getScoreCircleStyle = (score: number) => CIRCLE_STYLE[getScoreTier(score)];
export const getScoreBadgeStyle = (score: number) => BADGE_STYLE[getScoreTier(score)];
export const getScoreBarColor = (score: number) => BAR_COLOR[getScoreTier(score)];
export const getScoreLabel = (score: number) => LABEL[getScoreTier(score)];

// Grade-driven colors — one per OSCE band. Use these for the overall GRADE
// badge and total score so the color always matches the actual grade, even
// when an auto-fail forces "Clear Fail" at a high percentage.
const GRADE_TEXT: Record<Grade, string> = {
  Excellent: "text-emerald-600",
  "Good Pass": "text-[#457b9d]",
  "Clear Pass": "text-amber-600",
  Borderline: "text-orange-600",
  "Clear Fail": "text-rose-600",
};

const GRADE_BADGE: Record<Grade, string> = {
  Excellent: "bg-emerald-50 text-emerald-700 border-emerald-200/50",
  "Good Pass": "bg-[#457b9d]/[0.08] text-[#457b9d] border-[#457b9d]/20",
  "Clear Pass": "bg-amber-50 text-amber-700 border-amber-200/50",
  Borderline: "bg-orange-50 text-orange-700 border-orange-200/50",
  "Clear Fail": "bg-rose-50 text-rose-700 border-rose-200/50",
};

const GRADE_CIRCLE: Record<Grade, string> = {
  Excellent: "text-emerald-600 bg-emerald-50 border-emerald-200",
  "Good Pass": "text-[#457b9d] bg-[#457b9d]/[0.08] border-[#457b9d]/20",
  "Clear Pass": "text-amber-600 bg-amber-50 border-amber-200",
  Borderline: "text-orange-600 bg-orange-50 border-orange-200",
  "Clear Fail": "text-rose-600 bg-rose-50 border-rose-200",
};

export const getGradeTextColor = (grade: string) =>
  GRADE_TEXT[grade as Grade] ?? TEXT_COLOR.poor;
export const getGradeBadgeStyle = (grade: string) =>
  GRADE_BADGE[grade as Grade] ?? BADGE_STYLE.poor;
export const getGradeCircleStyle = (grade: string) =>
  GRADE_CIRCLE[grade as Grade] ?? CIRCLE_STYLE.poor;
