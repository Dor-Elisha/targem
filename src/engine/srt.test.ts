import { expect, it } from "vitest";
import { parseSrt } from "./srt";

it("reads BOM, CRLF, tags and a missing index line", () => {
  const cues = parseSrt(
    "\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\n\r\n00:00:03.000 --> 00:00:04.000\r\n{\\an8}- Hi\r\n- You\r\n",
  );
  expect(cues.map((c) => c.lines)).toEqual([["Hello"], ["- Hi", "- You"]]);
  expect(cues[1]).toMatchObject({ index: 2, startMs: 3000, endMs: 4000 });
});

it("keeps the original timing line", () => {
  expect(parseSrt("7\n00:00:01,50 --> 00:00:02,500 X1:10\nHi")[0]).toMatchObject({
    index: 1,
    time: "00:00:01,50 --> 00:00:02,500 X1:10",
    startMs: 1500,
  });
});

it("drops direction marks and blank display lines", () => {
  expect(parseSrt("1\n00:00:01,000 --> 00:00:02,000\n\u200Fשלום\u200F\n<b></b>")[0]?.lines).toEqual(["שלום"]);
});

it("returns no cues for an ASS file", () => {
  expect(parseSrt("[Script Info]\nTitle: x\n\n[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Hi")).toEqual([]);
});

it("skips a cue that shows nothing, so nothing has to be translated for it", () => {
  const cues = parseSrt("1\n00:00:01,000 --> 00:00:02,000\n<i></i>\n\n2\n00:00:03,000 --> 00:00:04,000\nHi");
  expect(cues).toHaveLength(1);
  expect(cues[0]).toMatchObject({ index: 1, lines: ["Hi"] });
});

it("keeps every line of a file with misplaced blank lines", () => {
  const first = "1\n00:00:01,000 --> 00:00:02,000";
  const second = "2\n00:00:03,000 --> 00:00:04,000\nBye";
  const linesOf = (text: string) => parseSrt(text).map((c) => c.lines);
  expect(linesOf(`${first}\nHi\n${second}`)).toEqual([["Hi"], ["Bye"]]);
  expect(linesOf(`${first}\n\nHi\n\n${second}`)).toEqual([["Hi"], ["Bye"]]);
  expect(linesOf(`${first}\nHi\n\nthere\n\n${second}`)).toEqual([["Hi", "there"], ["Bye"]]);
});

it("keeps a line of dialogue that is only a number", () => {
  const cues = parseSrt("1\n00:00:01,000 --> 00:00:02,000\n3\n\n2\n00:00:03,000 --> 00:00:04,000\n2\n\n00:00:05,000 --> 00:00:06,000\n1");
  expect(cues.map((c) => c.lines)).toEqual([["3"], ["2"], ["1"]]);
});
