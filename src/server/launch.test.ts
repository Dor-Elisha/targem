import { expect, it, vi } from "vitest";
import { launchHere, runToEnd } from "./launch";

it("advances until the run is done, and marks only the first slice as first", async () => {
  const advance = vi.fn(async () => advance.mock.calls.length === 3);
  const abandon = vi.fn();
  await launchHere({ advance, abandon }, "a", "1");
  await vi.waitFor(() => expect(advance.mock.calls).toEqual([["a", "1", true], ["a", "1", false], ["a", "1", false]]));
  expect(abandon).not.toHaveBeenCalled();
});

it("frees the place of a run that fails unexpectedly", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const abandon = vi.fn(async () => undefined);
  await launchHere({ advance: () => Promise.reject(new Error("disk full")), abandon }, "a", "1");
  await vi.waitFor(() => expect(abandon).toHaveBeenCalledWith("a", "1"));
  log.mockRestore();
});

it("can be waited for", async () => {
  let slices = 0;
  await runToEnd({ advance: async () => ++slices === 3, abandon: vi.fn() }, "a", "1");
  expect(slices).toBe(3);
});
