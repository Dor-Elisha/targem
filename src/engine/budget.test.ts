import { expect, it } from "vitest";
import { FAKE_PRICES as prices, fakeUsage } from "@/providers/fake/fakes";
import { Budget, costUsd } from "./budget";
import { RunStopped } from "./errors";

it("prices every kind of token", () => {
  const usage = fakeUsage({
    input: 1e6,
    output: 1e6,
    cacheRead: 1e6,
    cacheWrite: 1e6,
  });
  expect(costUsd(usage, prices)).toBeCloseTo(14.6);
});

it("adds up what was spent, starting from an earlier attempt", () => {
  const budget = new Budget({ capUsd: 3, spentUsd: 1, prices });
  expect(budget.charge(fakeUsage({ input: 0, output: 1e5 }))).toBeCloseTo(1);
  expect(budget.spentUsd).toBeCloseTo(2);
});

it("refuses a call that might not fit", () => {
  expect(() => new Budget({ capUsd: 3, spentUsd: 2.9, prices }).reserve(1000, 32_000)).toThrow(RunStopped);
  expect(() => new Budget({ capUsd: 3, prices }).reserve(100_000, 64_000)).not.toThrow();
});

it("never refuses without a cap, but still counts", () => {
  const budget = new Budget({ capUsd: null, spentUsd: 500, prices });
  expect(() => budget.reserve(1_000_000, 64_000)).not.toThrow();
  budget.charge(fakeUsage({ input: 0, output: 1e5 }));
  expect(budget.spentUsd).toBeCloseTo(501);
});

it("counts no money when the prices are not known, and accepts no cap then", () => {
  const budget = new Budget({ capUsd: null, prices: null });
  expect(budget.charge(fakeUsage())).toBeNull();
  expect(budget.spentUsd).toBe(0);
  expect(() => new Budget({ capUsd: 3, prices: null })).toThrow("needs a model with known prices");
});
