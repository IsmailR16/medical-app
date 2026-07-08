import "server-only";

import { createServiceRoleClient } from "@/lib/supabase/server";
import { buildOrderables, type OrderableItem } from "@/lib/db/dashboard";
import type { Grade } from "@/lib/ai/patient";

/**
 * Admin data layer — cross-user queries that intentionally do NOT scope by
 * user_id (unlike lib/db/dashboard.ts). Runs through the service-role client,
 * so every caller MUST already be behind the admin gate (see lib/auth/admin.ts).
 *
 * Not cached (unstable_cache) on purpose: admins want fresh numbers. At beta
 * scale these direct queries are cheap. Several aggregates fetch minimal-column
 * rows and reduce in JS — fine for now; move the heavy ones to SQL views / RPC
 * if the tables grow large.
 */

/* ------------------------------------------------------------------ */
/*  Date helpers (UTC — matches the rest of the app's period keys)     */
/* ------------------------------------------------------------------ */

function startOfUtcDay(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

function daysAgoUtc(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString();
}

/* ------------------------------------------------------------------ */
/*  Overview metrics                                                   */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  users: {
    total: number;
    activeToday: number;
    active7d: number;
    active30d: number;
    newToday: number;
    new7d: number;
    planCounts: Record<string, number>;
  };
  sessions: {
    total: number;
    active: number;
    submitted: number;
    evaluated: number;
    startedToday: number;
    started7d: number;
  };
  evaluations: {
    total: number;
    avgScorePct: number;
    diagnosisCorrectPct: number;
    gradeDistribution: Record<Grade, number>;
  };
  cases: {
    total: number;
    published: number;
  };
  feedback: {
    total: number;
    open: number;
  };
}

const EMPTY_GRADE_DIST: Record<Grade, number> = {
  Excellent: 0,
  "Good Pass": 0,
  "Clear Pass": 0,
  Borderline: 0,
  "Clear Fail": 0,
};

export async function getAdminOverview(): Promise<AdminOverview> {
  const sb = createServiceRoleClient();
  const today = startOfUtcDay();
  const d7 = daysAgoUtc(7);
  const d30 = daysAgoUtc(30);

  const [
    usersRes,
    totalSessions,
    activeSessions,
    submittedSessions,
    evaluatedSessions,
    sessionsToday,
    sessions7d,
    evalsRes,
    totalCases,
    publishedCases,
    feedbackCounts,
  ] = await Promise.all([
    sb.from("users").select("plan, last_login_at, created_at"),
    toCount(countSel(sb, "sessions")),
    toCount(countSel(sb, "sessions").eq("status", "active")),
    toCount(countSel(sb, "sessions").eq("status", "submitted")),
    toCount(countSel(sb, "sessions").eq("status", "evaluated")),
    toCount(countSel(sb, "sessions").gte("started_at", today)),
    toCount(countSel(sb, "sessions").gte("started_at", d7)),
    sb.from("evaluations").select("grade, total_score, diagnosis_correct"),
    toCount(countSel(sb, "cases")),
    toCount(countSel(sb, "cases").eq("is_published", true)),
    getFeedbackCountsSafe(sb),
  ]);

  // ---- Users ----
  const userRows = (usersRes.data ?? []) as {
    plan: string;
    last_login_at: string | null;
    created_at: string | null;
  }[];
  const planCounts: Record<string, number> = {};
  let activeToday = 0,
    active7d = 0,
    active30d = 0,
    newToday = 0,
    new7d = 0;
  for (const u of userRows) {
    planCounts[u.plan] = (planCounts[u.plan] ?? 0) + 1;
    if (u.last_login_at) {
      if (u.last_login_at >= today) activeToday++;
      if (u.last_login_at >= d7) active7d++;
      if (u.last_login_at >= d30) active30d++;
    }
    if (u.created_at) {
      if (u.created_at >= today) newToday++;
      if (u.created_at >= d7) new7d++;
    }
  }

  // ---- Evaluations ----
  const evalRows = (evalsRes.data ?? []) as {
    grade: string;
    total_score: number;
    diagnosis_correct: boolean;
  }[];
  const gradeDistribution: Record<Grade, number> = { ...EMPTY_GRADE_DIST };
  let scoreSum = 0;
  let correctCount = 0;
  for (const e of evalRows) {
    if (e.grade in gradeDistribution) gradeDistribution[e.grade as Grade]++;
    scoreSum += Number(e.total_score) || 0;
    if (e.diagnosis_correct) correctCount++;
  }
  const totalEvals = evalRows.length;

  return {
    users: {
      total: userRows.length,
      activeToday,
      active7d,
      active30d,
      newToday,
      new7d,
      planCounts,
    },
    sessions: {
      total: totalSessions,
      active: activeSessions,
      submitted: submittedSessions,
      evaluated: evaluatedSessions,
      startedToday: sessionsToday,
      started7d: sessions7d,
    },
    evaluations: {
      total: totalEvals,
      avgScorePct: totalEvals > 0 ? Math.round((scoreSum / totalEvals) * 100) : 0,
      diagnosisCorrectPct:
        totalEvals > 0 ? Math.round((correctCount / totalEvals) * 100) : 0,
      gradeDistribution,
    },
    cases: { total: totalCases, published: publishedCases },
    feedback: feedbackCounts,
  };
}

type Sb = ReturnType<typeof createServiceRoleClient>;

/**
 * Await a head+count query and return its count (0 if null). Callers build the
 * query (with any filters) and pass it in — a Supabase query builder is a
 * thenable resolving to a response that structurally has `count`.
 */
async function toCount(q: PromiseLike<{ count: number | null }>): Promise<number> {
  const { count } = await q;
  return count ?? 0;
}

/** Build a `head:true` count query for a table. */
function countSel(sb: Sb, table: string) {
  return sb.from(table).select("id", { count: "exact", head: true });
}

/** Feedback counts, tolerant of the table not existing yet (pre-migration). */
async function getFeedbackCountsSafe(sb: Sb): Promise<{ total: number; open: number }> {
  try {
    const [total, open] = await Promise.all([
      toCount(countSel(sb, "feedback")),
      toCount(countSel(sb, "feedback").in("status", ["new", "in_progress"])),
    ]);
    return { total, open };
  } catch {
    return { total: 0, open: 0 };
  }
}

/* ------------------------------------------------------------------ */
/*  Users list                                                        */
/* ------------------------------------------------------------------ */

export interface AdminUserRow {
  user_id: string;
  email: string;
  full_name: string | null;
  plan: string;
  subscription_status: string;
  university: string | null;
  study_term: string | null;
  last_login_at: string | null;
  created_at: string;
}

export type ActiveWithin = "today" | "7d" | "30d" | "inactive30d";
export type RegisteredWithin = "today" | "7d" | "30d";
export type UsersSort = "registered_desc" | "registered_asc" | "active_desc" | "name_asc";

export interface AdminUserFilters {
  q?: string; // free-text over name + email
  university?: string;
  studyTerm?: string;
  plan?: string;
  activeWithin?: ActiveWithin;
  registeredWithin?: RegisteredWithin;
  sort?: UsersSort;
}

/** Strip characters that would break PostgREST's `.or()` filter grammar. */
function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\]/g, "").trim().slice(0, 80);
}

export async function getAdminUsers(
  filters: AdminUserFilters = {},
  limit = 200
): Promise<AdminUserRow[]> {
  const sb = createServiceRoleClient();

  let query = sb
    .from("users")
    .select(
      "user_id, email, full_name, plan, subscription_status, university, study_term, last_login_at, created_at"
    );

  // Free-text search over name OR email
  const q = filters.q ? sanitizeSearch(filters.q) : "";
  if (q) {
    query = query.or(`full_name.ilike.*${q}*,email.ilike.*${q}*`);
  }

  if (filters.university) query = query.eq("university", filters.university);
  if (filters.studyTerm) query = query.eq("study_term", filters.studyTerm);
  if (filters.plan) query = query.eq("plan", filters.plan);

  // Last-active window
  switch (filters.activeWithin) {
    case "today":
      query = query.gte("last_login_at", startOfUtcDay());
      break;
    case "7d":
      query = query.gte("last_login_at", daysAgoUtc(7));
      break;
    case "30d":
      query = query.gte("last_login_at", daysAgoUtc(30));
      break;
    case "inactive30d":
      // Note: users who never logged in (last_login_at null) are excluded here.
      query = query.lt("last_login_at", daysAgoUtc(30));
      break;
  }

  // Registration window
  switch (filters.registeredWithin) {
    case "today":
      query = query.gte("created_at", startOfUtcDay());
      break;
    case "7d":
      query = query.gte("created_at", daysAgoUtc(7));
      break;
    case "30d":
      query = query.gte("created_at", daysAgoUtc(30));
      break;
  }

  // Sort
  switch (filters.sort) {
    case "registered_asc":
      query = query.order("created_at", { ascending: true });
      break;
    case "active_desc":
      query = query.order("last_login_at", { ascending: false, nullsFirst: false });
      break;
    case "name_asc":
      query = query.order("full_name", { ascending: true, nullsFirst: false });
      break;
    case "registered_desc":
    default:
      query = query.order("created_at", { ascending: false });
      break;
  }

  const { data } = await query.limit(limit);
  return (data as AdminUserRow[]) ?? [];
}

/* ------------------------------------------------------------------ */
/*  Recent sessions (across all users)                                */
/* ------------------------------------------------------------------ */

export interface AdminSessionRow {
  id: string;
  user_email: string;
  case_title: string;
  status: string;
  started_at: string;
  submitted_at: string | null;
}

export interface AdminSessionFilters {
  q?: string; // user email
  caseId?: string;
  status?: string; // active | submitted | evaluated
  startedWithin?: "today" | "7d" | "30d";
  sort?: "started_desc" | "started_asc";
}

export async function getAdminSessions(
  filters: AdminSessionFilters = {},
  limit = 50
): Promise<AdminSessionRow[]> {
  const sb = createServiceRoleClient();

  // Email search resolves to user_ids first; no matches → no rows.
  let userIdFilter: string[] | null = null;
  if (filters.q) {
    userIdFilter = await userIdsByEmail(sb, filters.q);
    if (userIdFilter !== null && userIdFilter.length === 0) return [];
  }

  let query = sb
    .from("sessions")
    .select("id, user_id, case_id, status, started_at, submitted_at");

  if (userIdFilter && userIdFilter.length > 0) query = query.in("user_id", userIdFilter);
  if (filters.caseId) query = query.eq("case_id", filters.caseId);
  if (filters.status) query = query.eq("status", filters.status);
  switch (filters.startedWithin) {
    case "today":
      query = query.gte("started_at", startOfUtcDay());
      break;
    case "7d":
      query = query.gte("started_at", daysAgoUtc(7));
      break;
    case "30d":
      query = query.gte("started_at", daysAgoUtc(30));
      break;
  }
  query = query.order("started_at", { ascending: filters.sort === "started_asc" });

  const { data: sessions } = await query.limit(limit);
  if (!sessions || sessions.length === 0) return [];

  const [caseMap, userMap] = await Promise.all([
    titleMap(sb, [...new Set(sessions.map((s) => s.case_id as string))]),
    emailMap(sb, [...new Set(sessions.map((s) => s.user_id as string))]),
  ]);

  return sessions.map((s) => ({
    id: s.id as string,
    user_email: userMap.get(s.user_id as string) ?? "(okänd)",
    case_title: caseMap.get(s.case_id as string) ?? "Okänt fall",
    status: s.status as string,
    started_at: s.started_at as string,
    submitted_at: (s.submitted_at as string) ?? null,
  }));
}

/* ------------------------------------------------------------------ */
/*  Full session detail (transcript + ordered tests + submission)      */
/* ------------------------------------------------------------------ */

export interface AdminSessionMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}

export interface AdminSessionDetail {
  id: string;
  user_id: string;
  user_email: string;
  case_id: string;
  case_title: string;
  case_specialty: string;
  case_clinical_setting: string;
  hidden_diagnosis: string;
  status: string;
  started_at: string;
  submitted_at: string | null;
  evaluated_at: string | null;
  primary_diagnosis: string | null;
  differential_diagnoses: string[] | null;
  treatment_plan: string | null;
  reasoning: string | null;
  /** Only the investigations the student actually ordered (revealed), with values. */
  ordered_items: OrderableItem[];
  messages: AdminSessionMessage[];
  /** Evaluation id if the session was graded — for the "justera bedömning" link. */
  evaluation_id: string | null;
}

export async function getAdminSessionDetail(
  sessionId: string
): Promise<AdminSessionDetail | null> {
  const sb = createServiceRoleClient();

  const { data: session } = await sb.from("sessions").select("*").eq("id", sessionId).single();
  if (!session) return null;

  const [{ data: caseRow }, { data: messages }, userMap, { data: ev }] = await Promise.all([
    sb
      .from("cases")
      .select("title, specialty, clinical_setting, simulation, evaluation")
      .eq("id", session.case_id)
      .single(),
    sb
      .from("messages")
      .select("id, role, content, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true }),
    emailMap(sb, [session.user_id as string]),
    sb.from("evaluations").select("id").eq("session_id", sessionId).maybeSingle(),
  ]);

  const revealedItems = (session.revealed_items as string[] | null) ?? [];
  const ordered_items = buildOrderables(caseRow?.simulation, revealedItems).filter((o) => o.revealed);
  const hiddenDx =
    (caseRow?.evaluation as { hidden_diagnosis?: string } | null)?.hidden_diagnosis ?? "";

  return {
    id: session.id,
    user_id: session.user_id,
    user_email: userMap.get(session.user_id as string) ?? "(okänd)",
    case_id: session.case_id,
    case_title: caseRow?.title ?? "Okänt fall",
    case_specialty: caseRow?.specialty ?? "",
    case_clinical_setting: caseRow?.clinical_setting ?? "",
    hidden_diagnosis: hiddenDx,
    status: session.status,
    started_at: session.started_at,
    submitted_at: session.submitted_at ?? null,
    evaluated_at: session.evaluated_at ?? null,
    primary_diagnosis: session.primary_diagnosis ?? null,
    differential_diagnoses: session.differential_diagnoses ?? null,
    treatment_plan: session.treatment_plan ?? null,
    reasoning: session.reasoning ?? null,
    ordered_items,
    messages: (messages as AdminSessionMessage[]) ?? [],
    evaluation_id: ev?.id ?? null,
  };
}

/* ------------------------------------------------------------------ */
/*  Recent evaluations (across all users)                             */
/* ------------------------------------------------------------------ */

export interface AdminEvaluationRow {
  id: string;
  session_id: string;
  user_email: string;
  case_title: string;
  total_score: number;
  grade: Grade;
  diagnosis_correct: boolean;
  edited_at: string | null;
  created_at: string;
}

export interface AdminEvaluationFilters {
  q?: string; // user email
  caseId?: string;
  grade?: Grade;
  diagnosisCorrect?: "yes" | "no";
  edited?: boolean; // only manually-overridden evaluations
  createdWithin?: "today" | "7d" | "30d";
  sort?: "created_desc" | "score_desc" | "score_asc";
}

export async function getAdminEvaluations(
  filters: AdminEvaluationFilters = {},
  limit = 50
): Promise<AdminEvaluationRow[]> {
  const sb = createServiceRoleClient();

  let userIdFilter: string[] | null = null;
  if (filters.q) {
    userIdFilter = await userIdsByEmail(sb, filters.q);
    if (userIdFilter !== null && userIdFilter.length === 0) return [];
  }

  let query = sb
    .from("evaluations")
    .select(
      "id, session_id, user_id, case_id, total_score, grade, diagnosis_correct, edited_at, created_at"
    );

  if (userIdFilter && userIdFilter.length > 0) query = query.in("user_id", userIdFilter);
  if (filters.caseId) query = query.eq("case_id", filters.caseId);
  if (filters.grade) query = query.eq("grade", filters.grade);
  if (filters.diagnosisCorrect === "yes") query = query.eq("diagnosis_correct", true);
  if (filters.diagnosisCorrect === "no") query = query.eq("diagnosis_correct", false);
  if (filters.edited) query = query.not("edited_at", "is", null);
  switch (filters.createdWithin) {
    case "today":
      query = query.gte("created_at", startOfUtcDay());
      break;
    case "7d":
      query = query.gte("created_at", daysAgoUtc(7));
      break;
    case "30d":
      query = query.gte("created_at", daysAgoUtc(30));
      break;
  }
  switch (filters.sort) {
    case "score_desc":
      query = query.order("total_score", { ascending: false });
      break;
    case "score_asc":
      query = query.order("total_score", { ascending: true });
      break;
    default:
      query = query.order("created_at", { ascending: false });
      break;
  }

  const { data: evals } = await query.limit(limit);
  if (!evals || evals.length === 0) return [];

  const [caseMap, userMap] = await Promise.all([
    titleMap(sb, [...new Set(evals.map((e) => e.case_id as string))]),
    emailMap(sb, [...new Set(evals.map((e) => e.user_id as string))]),
  ]);

  return evals.map((e) => ({
    id: e.id as string,
    session_id: e.session_id as string,
    user_email: userMap.get(e.user_id as string) ?? "(okänd)",
    case_title: caseMap.get(e.case_id as string) ?? "Okänt fall",
    total_score: Number(e.total_score) || 0,
    grade: e.grade as Grade,
    diagnosis_correct: e.diagnosis_correct as boolean,
    edited_at: (e.edited_at as string) ?? null,
    created_at: e.created_at as string,
  }));
}

/* ------------------------------------------------------------------ */
/*  Cases list with per-case quality stats                            */
/* ------------------------------------------------------------------ */

export interface AdminCaseRow {
  id: string;
  title: string;
  specialty: string;
  clinical_setting: string;
  is_published: boolean;
  source_type: string;
  updated_at: string;
  attempts: number;
  evaluatedCount: number;
  avgScorePct: number | null;
  diagnosisCorrectPct: number | null;
  autoFailCount: number;
}

export async function getAdminCases(): Promise<AdminCaseRow[]> {
  const sb = createServiceRoleClient();

  const [{ data: cases }, { data: sessions }, { data: evals }] = await Promise.all([
    sb
      .from("cases")
      .select("id, title, specialty, clinical_setting, is_published, source_type, updated_at")
      .order("updated_at", { ascending: false }),
    sb.from("sessions").select("case_id"),
    sb.from("evaluations").select("case_id, total_score, diagnosis_correct, auto_fail_triggered"),
  ]);

  if (!cases || cases.length === 0) return [];

  const attemptsByCase = new Map<string, number>();
  for (const s of sessions ?? []) {
    const k = s.case_id as string;
    attemptsByCase.set(k, (attemptsByCase.get(k) ?? 0) + 1);
  }

  interface Agg {
    n: number;
    scoreSum: number;
    correct: number;
    autoFail: number;
  }
  const evalByCase = new Map<string, Agg>();
  for (const e of evals ?? []) {
    const k = e.case_id as string;
    const agg = evalByCase.get(k) ?? { n: 0, scoreSum: 0, correct: 0, autoFail: 0 };
    agg.n++;
    agg.scoreSum += Number(e.total_score) || 0;
    if (e.diagnosis_correct) agg.correct++;
    if (Array.isArray(e.auto_fail_triggered) && e.auto_fail_triggered.length > 0) agg.autoFail++;
    evalByCase.set(k, agg);
  }

  return cases.map((c) => {
    const agg = evalByCase.get(c.id as string);
    return {
      id: c.id as string,
      title: c.title as string,
      specialty: c.specialty as string,
      clinical_setting: c.clinical_setting as string,
      is_published: c.is_published as boolean,
      source_type: c.source_type as string,
      updated_at: c.updated_at as string,
      attempts: attemptsByCase.get(c.id as string) ?? 0,
      evaluatedCount: agg?.n ?? 0,
      avgScorePct: agg && agg.n > 0 ? Math.round((agg.scoreSum / agg.n) * 100) : null,
      diagnosisCorrectPct: agg && agg.n > 0 ? Math.round((agg.correct / agg.n) * 100) : null,
      autoFailCount: agg?.autoFail ?? 0,
    };
  });
}

/** Full case row for the editor (includes raw simulation + evaluation JSONB). */
export interface AdminCaseDetail {
  id: string;
  title: string;
  description: string;
  specialty: string;
  clinical_setting: string;
  is_published: boolean;
  source_type: string;
  generated_by: string | null;
  simulation: unknown;
  evaluation: unknown;
  updated_at: string;
}

export async function getAdminCase(id: string): Promise<AdminCaseDetail | null> {
  const sb = createServiceRoleClient();
  const { data } = await sb
    .from("cases")
    .select(
      "id, title, description, specialty, clinical_setting, is_published, source_type, generated_by, simulation, evaluation, updated_at"
    )
    .eq("id", id)
    .single();
  return (data as AdminCaseDetail) ?? null;
}

/* ------------------------------------------------------------------ */
/*  Evaluation detail (for override)                                  */
/* ------------------------------------------------------------------ */

export interface AdminEvaluationDetail {
  id: string;
  session_id: string;
  user_id: string;
  user_email: string;
  case_id: string;
  case_title: string;
  case_specialty: string;
  hidden_diagnosis: string;
  total_score: number;
  grade: Grade;
  rubric_scores: unknown;
  auto_fail_triggered: unknown;
  summary: string;
  strengths: string[];
  improvements: string[];
  diagnosis_correct: boolean;
  unnecessary_orders: unknown;
  edited_by: string | null;
  edited_at: string | null;
  admin_note: string | null;
  created_at: string;
  // Student submission (from the session)
  primary_diagnosis: string | null;
  differential_diagnoses: string[] | null;
  treatment_plan: string | null;
  reasoning: string | null;
}

export async function getAdminEvaluation(
  evalId: string
): Promise<AdminEvaluationDetail | null> {
  const sb = createServiceRoleClient();
  const { data: ev } = await sb.from("evaluations").select("*").eq("id", evalId).single();
  if (!ev) return null;

  const [{ data: session }, { data: caseRow }, userMap] = await Promise.all([
    sb
      .from("sessions")
      .select("primary_diagnosis, differential_diagnoses, treatment_plan, reasoning")
      .eq("id", ev.session_id)
      .single(),
    sb.from("cases").select("title, specialty, evaluation").eq("id", ev.case_id).single(),
    emailMap(sb, [ev.user_id as string]),
  ]);

  const hiddenDx =
    (caseRow?.evaluation as { hidden_diagnosis?: string } | null)?.hidden_diagnosis ?? "";

  return {
    id: ev.id,
    session_id: ev.session_id,
    user_id: ev.user_id,
    user_email: userMap.get(ev.user_id as string) ?? "(okänd)",
    case_id: ev.case_id,
    case_title: caseRow?.title ?? "Okänt fall",
    case_specialty: caseRow?.specialty ?? "",
    hidden_diagnosis: hiddenDx,
    total_score: Number(ev.total_score) || 0,
    grade: ev.grade as Grade,
    rubric_scores: ev.rubric_scores,
    auto_fail_triggered: ev.auto_fail_triggered,
    summary: ev.summary ?? "",
    strengths: Array.isArray(ev.strengths) ? ev.strengths : [],
    improvements: Array.isArray(ev.improvements) ? ev.improvements : [],
    diagnosis_correct: Boolean(ev.diagnosis_correct),
    unnecessary_orders: ev.unnecessary_orders,
    edited_by: ev.edited_by ?? null,
    edited_at: ev.edited_at ?? null,
    admin_note: ev.admin_note ?? null,
    created_at: ev.created_at,
    primary_diagnosis: session?.primary_diagnosis ?? null,
    differential_diagnoses: session?.differential_diagnoses ?? null,
    treatment_plan: session?.treatment_plan ?? null,
    reasoning: session?.reasoning ?? null,
  };
}

/* ------------------------------------------------------------------ */
/*  Feedback list                                                     */
/* ------------------------------------------------------------------ */

export type FeedbackStatus = "new" | "in_progress" | "resolved";

export interface AdminFeedbackRow {
  id: string;
  category: string;
  message: string;
  url: string | null;
  status: FeedbackStatus;
  admin_notes: string | null;
  user_email: string;
  session_id: string | null;
  case_id: string | null;
  case_title: string | null;
  /** Evaluation id for the linked session (if it was graded) — enables the fix loop. */
  evaluation_id: string | null;
  created_at: string;
}

export async function getAdminFeedback(
  status?: FeedbackStatus
): Promise<AdminFeedbackRow[]> {
  const sb = createServiceRoleClient();
  let q = sb
    .from("feedback")
    .select(
      "id, category, message, url, status, admin_notes, user_id, session_id, case_id, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (status) q = q.eq("status", status);

  const { data: rows } = await q;
  if (!rows || rows.length === 0) return [];

  const caseIds = [...new Set(rows.map((r) => r.case_id).filter(Boolean) as string[])];
  const sessionIds = [...new Set(rows.map((r) => r.session_id).filter(Boolean) as string[])];

  const [caseMap, userMap, evalBySession] = await Promise.all([
    titleMap(sb, caseIds),
    emailMap(sb, [...new Set(rows.map((r) => r.user_id as string))]),
    evalIdBySession(sb, sessionIds),
  ]);

  return rows.map((r) => ({
    id: r.id as string,
    category: r.category as string,
    message: r.message as string,
    url: (r.url as string) ?? null,
    status: r.status as FeedbackStatus,
    admin_notes: (r.admin_notes as string) ?? null,
    user_email: userMap.get(r.user_id as string) ?? "(okänd)",
    session_id: (r.session_id as string) ?? null,
    case_id: (r.case_id as string) ?? null,
    case_title: r.case_id ? caseMap.get(r.case_id as string) ?? null : null,
    evaluation_id: r.session_id ? evalBySession.get(r.session_id as string) ?? null : null,
    created_at: r.created_at as string,
  }));
}

/* ------------------------------------------------------------------ */
/*  Small join helpers                                                */
/* ------------------------------------------------------------------ */

async function titleMap(sb: Sb, caseIds: string[]): Promise<Map<string, string>> {
  if (caseIds.length === 0) return new Map();
  const { data } = await sb.from("cases").select("id, title").in("id", caseIds);
  return new Map((data ?? []).map((c: { id: string; title: string }) => [c.id, c.title]));
}

async function emailMap(sb: Sb, userIds: string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const { data } = await sb.from("users").select("user_id, email").in("user_id", userIds);
  return new Map(
    (data ?? []).map((u: { user_id: string; email: string }) => [u.user_id, u.email])
  );
}

/**
 * Resolve a free-text email search to matching Clerk user_ids. Returns null
 * when there's no usable search term (→ caller applies no user filter), or an
 * array (possibly empty → caller should return no rows).
 */
async function userIdsByEmail(sb: Sb, q: string): Promise<string[] | null> {
  const safe = sanitizeSearch(q);
  if (!safe) return null;
  const { data } = await sb
    .from("users")
    .select("user_id")
    .ilike("email", `%${safe}%`)
    .limit(1000);
  return (data ?? []).map((u: { user_id: string }) => u.user_id);
}

/** Lightweight {id,title} list of all cases for filter dropdowns. */
export interface CaseOption {
  id: string;
  title: string;
}

export async function getCaseOptions(): Promise<CaseOption[]> {
  const sb = createServiceRoleClient();
  const { data } = await sb.from("cases").select("id, title").order("title", { ascending: true });
  return (data as CaseOption[]) ?? [];
}

/** Map session_id → evaluation_id for the given sessions (only those graded). */
async function evalIdBySession(sb: Sb, sessionIds: string[]): Promise<Map<string, string>> {
  if (sessionIds.length === 0) return new Map();
  const { data } = await sb
    .from("evaluations")
    .select("id, session_id")
    .in("session_id", sessionIds);
  return new Map(
    (data ?? []).map((e: { id: string; session_id: string }) => [e.session_id, e.id])
  );
}
