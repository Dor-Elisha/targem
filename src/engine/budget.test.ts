import { expect, it } from "vitest";
import { fakeUsage } from "@/providers/fakes";
import { Budget, costUsd } from "./budget";
import { RunStopped } from "./errors";

it("prices every kind of token", () => {
  const usage = fakeUsage({
    input_tokens: 1e6,
    output_tokens: 1e6,
    cache_read_input_tokens: 1e6,
    cache_creation_input_tokens: 1e6,
  });
  expect(costUsd(usage)).toBeCloseTo(14.6);
});

it("adds up what was spent, starting from an earlier attempt", () => {
  const budget = new Budget(3, 1);
  expect(budget.charge(fakeUsage({ input_tokens: 0, output_tokens: 1e5 }))).toBeCloseTo(1);
  expect(budget.spentUsd).toBeCloseTo(2);
});

it("refuses a call that might not fit", () => {
  expect(() => new Budget(3, 2.9).reserve(1000, 32_000)).toThrow(RunStopped);
  expect(() => new Budget(3, 0).reserve(100_000, 64_000)).not.toThrow();
});

it("never refuses without a cap, but still counts", () => {
  const budget = new Budget(null, 500);
  expect(() => budget.reserve(1_000_000, 64_000)).not.toThrow();
  budget.charge(fakeUsage({ input_tokens: 0, output_tokens: 1e5 }));
  expect(budget.spentUsd).toBeCloseTo(501);
});
