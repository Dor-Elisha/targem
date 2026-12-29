import type Anthropic from "@anthropic-ai/sdk";
import { RunStopped } from "./errors";

/** US dollars for each million tokens of claude-sonnet-5-6. */
const PRICE = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 };

/** The most a run may spend on a public address. The owner continues past it by resuming, which adds the same amount again. */
export const RUN_CAP_USD = 3;

/** Hebrew and Japanese take more tokens per character than English, so assume few characters each. */
const CHARS_PER_TOKEN = 2;

export function costUsd(usage: Anthropic.Usage): number {
  return (
    (usage.input_tokens * PRICE.input +
      usage.output_tokens * PRICE.output +
      (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite) /
    1_000_000
  );
}

/** Counts what a run spends. With a cap, it keeps the run under it by checking the worst case before each call. */
export class Budget {
  #spentUsd: number;

  constructor(
    readonly capUsd: number | null,
    spentUsd = 0,
  ) {
    this.#spentUsd = spentUsd;
  }

  get spentUsd(): number {
    return this.#spentUsd;
  }

  reserve(inputChars: number, maxTokens: number): void {
    if (this.capUsd === null) return;
    const inputTokens = inputChars / CHARS_PER_TOKEN;
    const worstCase = (inputTokens * PRICE.cacheWrite + maxTokens * PRICE.output) / 1_000_000;
    if (this.#spentUsd + worstCase > this.capUsd) {
      throw new RunStopped("budget", "This episode took more work than one run allows.");
    }
  }

  charge(usage: Anthropic.Usage): number {
    const cost = costUsd(usage);
    this.#spentUsd += cost;
    return cost;
  }
}
