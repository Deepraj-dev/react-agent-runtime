import type { TextUsage } from "./contracts.js";

export interface TextPricing {
  readonly inputUsdPerMillion: number;
  readonly outputUsdPerMillion: number;
}

export function estimateTextCostUsd(
  usage: TextUsage,
  pricing: TextPricing,
): number | undefined {
  const { inputUsdPerMillion, outputUsdPerMillion } = pricing;
  if (
    [inputUsdPerMillion, outputUsdPerMillion].some(
      (rate) => !Number.isFinite(rate) || rate < 0,
    )
  ) {
    throw new RangeError("Token prices must be finite nonnegative numbers.");
  }

  const { inputTokens, outputTokens } = usage;
  if (inputTokens === undefined || outputTokens === undefined) return undefined;

  return (
    (inputTokens / 1_000_000) * inputUsdPerMillion +
    (outputTokens / 1_000_000) * outputUsdPerMillion
  );
}
