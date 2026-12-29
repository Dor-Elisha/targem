import { expect, it } from "vitest";
import { recording } from "@/recordings";
import { locateCheckpoint } from "./checkpoints";
import { runRecordSchema } from "./run";

const target = { imdb: "tt1000001", season: 1, episode: 1 };

it("reads files that were found when only English was possible", () => {
  const located = { title: "Quiet Harbor", target, source: target, kitsuId: null, fileId: "good", evidence: { status: "confirmed", detail: "" } };
  expect(locateCheckpoint.parse({ located, base: [], refs: {} }).located.lang).toBe("eng");
});

it("reads a run that stopped because it had no English", () => {
  const stop = { reason: "no_english", message: "No English subtitles." };
  expect(runRecordSchema.parse({ ...recording.run, status: "stopped", stop }).stop).toEqual(stop);
});

it("reads the summary of a run from that time", () => {
  const { summary, ...run } = recording.run;
  if (!summary) throw new Error("The recorded run has a summary");
  const old = { ...run, summary: { ...summary, sourceLang: undefined } };
  expect(runRecordSchema.parse(old).summary?.sourceLang).toBe("eng");
});
