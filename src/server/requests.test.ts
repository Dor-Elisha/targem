import { expect, it } from "vitest";
import { parseResume, parseStart } from "./requests";

const body = { input: " Quiet Harbor S01E02 ", replace: false, capUsd: 3 };

it("accepts a complete request", () => {
  expect(parseStart(body)).toEqual({ ok: true, value: { ...body, input: "Quiet Harbor S01E02" } });
  expect(parseResume({ capUsd: 20 })).toEqual({ ok: true, value: { capUsd: 20 } });
});

it.each([0.49, 20.01, "3", null])("rejects the cap %j", (capUsd) => {
  const error = "Choose a cost cap between $0.50 and $20";
  expect(parseStart({ ...body, capUsd })).toEqual({ ok: false, error });
  expect(parseResume({ capUsd })).toEqual({ ok: false, error });
});

it.each(["Quiet Harbor", "", "  "])("asks for an episode number in %j", (input) => {
  expect(parseStart({ ...body, input })).toEqual({
    ok: false,
    error: "Add an episode number, for example S02E13",
  });
});

it.each([null, "text", { ...body, replace: "yes" }, { ...body, input: `1${"a".repeat(200)}` }])(
  "rejects %j",
  (value) => expect(parseStart(value).ok).toBe(false),
);
