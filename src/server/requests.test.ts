import { expect, it } from "vitest";
import { parseStart } from "./requests";

const body = { input: " Quiet Harbor S01E02 " };

it("accepts a complete request", () => {
  expect(parseStart(body)).toEqual({ ok: true, value: { ...body, input: "Quiet Harbor S01E02" } });
});

it.each(["Quiet Harbor", "", "  "])("asks for an episode number in %j", (input) => {
  expect(parseStart({ ...body, input })).toEqual({
    ok: false,
    error: "Add an episode number, for example S02E13",
  });
});

it.each([null, "text", { ...body, input: `1${"a".repeat(200)}` }])(
  "rejects %j",
  (value) => expect(parseStart(value).ok).toBe(false),
);
