// Only the authenticated OpenAI WebSocket supplies these counters. They are
// cumulative snapshots, including any prepaid seconds, not incremental deltas.
export function liveUsage(raw) {
  const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
  if (!valid(raw?.seconds)) return null;
  const paused = raw.paused_seconds ?? (valid(raw.active_seconds) ? raw.seconds - raw.active_seconds : 0);
  if (!valid(paused)) return null;
  const active = raw.active_seconds ?? raw.seconds - paused;
  return valid(active) && active + paused === raw.seconds ? { active, paused } : null;
}

// Idempotent settlement. Never release a reservation on a network timeout.
export async function updateCall(db, id, kind, usage, reason, activity = null) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await db.rpc("update_voice_call", {
        p_id: id, p_kind: kind, p_active: usage?.active ?? 0, p_standby: usage?.paused ?? 0,
        p_reason: reason, p_activity: activity,
      }).abortSignal(AbortSignal.timeout(2000));
      if (!error) return data === true;
    } catch { /* Retry once. */ }
  }
  console.error("Could not save voice call state", kind);
  return false;
}
