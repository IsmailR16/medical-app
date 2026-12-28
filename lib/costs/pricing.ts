import "server-only";

// Standard USD list prices, https://developers.openai.com/api/docs/pricing
// Update the version with each change. Postgres prices each row at its own rates.
export const PRICING_VERSION = "2026-12-28";
export const CHAT_RATES = {
  "gpt-6-luna": { input_per_million: 0.1, cached_per_million: 0.01, output_per_million: 0.5 },
  "gpt-4.1-mini": { input_per_million: 0.4, cached_per_million: 0.1, output_per_million: 1.6 },
  "gpt-5.4-mini": { input_per_million: 0.75, cached_per_million: 0.075, output_per_million: 4.5 },
} as const;
export type ChatModel = keyof typeof CHAT_RATES;
export type ChatUsage = {
  prompt_tokens: number;
  completion_tokens: number;
  prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number };
};

/** Snapshot per-request rates for the existing ledger's input, cache-read and output columns. */
export function chatRates(model: ChatModel, usage?: ChatUsage) {
  const rates = CHAT_RATES[model];
  if (model !== "gpt-6-luna" || !usage) return rates;

  // The long-context tier applies to the whole request, including cached input.
  const long = usage.prompt_tokens > 272_000;
  const input = rates.input_per_million * (long ? 2 : 1);
  const reads = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const writes = usage.prompt_tokens_details?.cache_write_tokens ?? 0;
  const uncached = usage.prompt_tokens - reads;
  // Default cache writes cost 1.25x and are already counted in uncached input.
  // Blend only the surcharge into that rate so Postgres counts each token once.
  return {
    input_per_million: uncached ? input * (1 + 0.25 * writes / uncached) : input,
    cached_per_million: rates.cached_per_million * (long ? 2 : 1),
    output_per_million: rates.output_per_million * (long ? 1.5 : 1),
  };
}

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
