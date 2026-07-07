import { auth } from "@clerk/nextjs/server";

/**
 * Admin access control — env-allowlist based.
 *
 * The two founder accounts are listed by Clerk user_id in the ADMIN_USER_IDS
 * env var (comma-separated), e.g.:
 *   ADMIN_USER_IDS=user_2abc...,user_2def...
 *
 * There is NO admin role in the database. Admin queries run through the
 * service-role Supabase client (which bypasses RLS), so the allowlist check
 * IS the security boundary. It is enforced in three places (defense in depth):
 *   1. proxy.ts middleware — blocks /admin + /api/admin routes at the edge
 *   2. app/(admin)/layout.tsx — re-checks before rendering any admin page
 *   3. every admin server action — re-checks before mutating
 *
 * NOTE: intentionally NOT marked "server-only" — proxy.ts (edge middleware)
 * imports isAdminUserId. ADMIN_USER_IDS is not NEXT_PUBLIC, so it is never
 * exposed to the client regardless.
 */

/** Parse ADMIN_USER_IDS into a trimmed, non-empty list of Clerk user_ids. */
export function getAdminUserIds(): string[] {
  return (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** True if the given Clerk user_id is in the admin allowlist. */
export function isAdminUserId(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return getAdminUserIds().includes(userId);
}

/**
 * Server-side guard for admin pages / actions. Returns the admin's Clerk
 * user_id if authorized, or null otherwise. Callers decide how to respond
 * (redirect for pages, error for actions).
 */
export async function getAdminUserId(): Promise<string | null> {
  const { userId } = await auth();
  return isAdminUserId(userId) ? userId! : null;
}
