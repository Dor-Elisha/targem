import { expect, it } from "vitest";
import { cue } from "@tests/fixtures/cues";
import { alignedCues, analysisOf } from "@tests/fixtures/episode";
import { languageName, renderAnalysis, renderCues, renderHebrew } from "./render";

it("writes each cue with its time and every language", () => {
  const cues = [{ ...cue(12, 41_250, 43_000, "Where were you?", "Tell me."), refs: { ara: ["أين كنتِ؟"] } }];
  expect(renderCues(cues, "eng")).toBe("#12 00:41.2 ENG Where were you? | Tell me. / ARA أين كنتِ؟");
});

it("puts the source language first", () => {
  const spanish = cue(1, 0, 1000, "¿Dónde estabas?");
  const refs = { ara: ["أين كنتِ؟"], eng: ["Where were you?"] };
  expect(renderCues([{ ...spanish, refs }], "spa")).toBe(
    "#1 00:00.0 SPA ¿Dónde estabas? / ENG Where were you? / ARA أين كنتِ؟",
  );
  expect(renderCues([{ ...cue(1, 0, 1000, "어디 있었어?"), refs: {} }], "kor")).toBe("#1 00:00.0 KOR 어디 있었어?");
});

it("names languages the standard list does not have", () => {
  expect(languageName("kor")).toBe("Korean");
  expect(languageName("pob")).toBe("Brazilian Portuguese");
  expect(languageName("zht")).toBe("Traditional Chinese");
});

it("writes the Hebrew with its display lines", () => {
  expect(renderHebrew([{ cue: 3, lines: ["איפה היית?", "ספרי לי."] }])).toBe("#3 איפה היית? | ספרי לי.");
});

it("writes scenes and only what is known about each cue", () => {
  const analysis = analysisOf(alignedCues.slice(0, 2), [1, 2]);
  const [first, second] = analysis.cues;
  if (!first || !second) throw new Error("expected two cues");
  analysis.cues = [
    first,
    { ...second, speaker: null, speakerGender: "unknown", addressee: "Tomas", addresseeGender: "m", about: "Lena", confidence: "low", meaning: "She left" },
  ];
  expect(renderAnalysis(analysis)).toBe(
    [
      "Original language: Japanese",
      "Scene 1 (cues 1-1): Scene 1",
      "#1 from Mira (f)",
      "Scene 2 (cues 2-2): Scene 2",
      "#2 to Tomas (m); about Lena; low confidence; really means: She left",
    ].join("\n"),
  );
});

it("says that the source is the original when its language has no code of its own", () => {
  const analysis = { ...analysisOf(alignedCues.slice(0, 1)), originalLanguage: null, sourceIsOriginal: true };
  expect(renderAnalysis(analysis)).toMatch(/^The source is in the original language\./);
});

it("leaves the original language out when it is not known", () => {
  const analysis = { ...analysisOf(alignedCues.slice(0, 1)), originalLanguage: null };
  expect(renderAnalysis(analysis)).toMatch(/^Scene 1/);
});
