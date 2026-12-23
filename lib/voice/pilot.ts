import "server-only";

/** Local development is open to signed-in testers. On hosted builds use Clerk user IDs. */
export function isVoicePilotEnabled(userId: string): boolean {
  const testers = process.env.VOICE_PILOT_USER_IDS;
  if (testers === undefined) return process.env.NODE_ENV === "development";
  return testers.split(",").some((id) => id.trim() === userId);
}
