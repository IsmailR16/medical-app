import "server-only";

// Standard USD list prices, https://developers.openai.com/api/docs/pricing
// Update the version with each change. Postgres prices each row at its own rates.
export const PRICING_VERSION = "2026-12-24";
export const CHAT_RATES = {
  "gpt-4.1-mini": { input_per_million: 0.4, cached_per_million: 0.1, output_per_million: 1.6 },
  "gpt-5.4-mini": { input_per_million: 0.75, cached_per_million: 0.075, output_per_million: 4.5 },
} as const;
export const LIVE_MODEL = "gpt-live-1.1";
export const LIVE_RATES = {
  active_per_minute: 0.05,
  standby_per_minute: 0.02,
  // Default WebRTC startup. Revisit if changing to warm or speech-triggered startup.
  minimum_seconds: 15,
} as const;

/** Planning rate only. Keep the USD figure for invoice reconciliation. */
export function sekPerUsd() {
  const rate = Number(process.env.AI_COST_SEK_PER_USD);
  return Number.isFinite(rate) && rate >= 0.000001 && rate < 1_000_000
    ? Number(rate.toFixed(6)) : 10;
}
