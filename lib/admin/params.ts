/**
 * Tiny helpers for parsing/whitelisting admin list-page searchParams.
 * Keeps junk/invalid values from ever reaching a DB query.
 */

export function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Return v only if it's in the allowlist. */
export function pickParam<T extends string>(
  v: string | undefined,
  allowed: readonly string[]
): T | undefined {
  return v && allowed.includes(v) ? (v as T) : undefined;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Return v only if it's a well-formed UUID (avoids Postgres cast errors). */
export function uuidParam(v: string | undefined): string | undefined {
  return v && UUID_RE.test(v) ? v : undefined;
}
