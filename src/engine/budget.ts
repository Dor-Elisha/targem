import { RunStopped } from "./errors";
import type { Prices, TokenUsage } from "./model";

/** The most a run may spend on a public address. The owner continues past it by resuming, which adds the same amount again. */
export const RUN_CAP_USD = 3;

/** Hebrew and Japanese take more tokens per character than English, so assume few characters each. */
const CHARS_PER_TOKEN = 2;

export function costUsd(usage: TokenUsage, prices: Prices): number {
  return (
    (usage.input * prices.input +
      usage.output * prices.output +
      usage.cacheRead * prices.cacheRead +
      usage.cacheWrite * prices.cacheWrite) /
    1_000_000
  );
}

type BudgetOptions = { capUsd: number | null; prices: Prices | null; spentUsd?: number };

/** Counts what a run spends. With a cap, it keeps the run under it by checking the worst case before each call. */
export class Budget {
  readonly #capUsd: number | null;
  readonly #prices: Prices | null;
  #spentUsd: number;

  constructor({ capUsd, prices, spentUsd = 0 }: BudgetOptions) {
    if (capUsd !== null && !prices) throw new Error("A spending cap needs a model with known prices");
    this.#capUsd = capUsd;
    this.#prices = prices;
    this.#spentUsd = spentUsd;
  }

  get spentUsd(): number {
    return this.#spentUsd;
  }

  reserve(inputChars: number, maxTokens: number): void {
    if (this.#capUsd === null || !this.#prices) return;
    const worstCase = costUsd(
      { input: 0, cacheRead: 0, cacheWrite: inputChars / CHARS_PER_TOKEN, output: maxTokens },
      this.#prices,
    );
    if (this.#spentUsd + worstCase > this.#capUsd) {
      throw new RunStopped("budget", "This episode took more work than one run allows.");
    }
  }

  /** Returns what the call cost, or null when that is not known. */
  charge(usage: TokenUsage): number | null {
    if (!this.#prices) return null;
    const cost = costUsd(usage, this.#prices);
    this.#spentUsd += cost;
    return cost;
  }
}
