import type { Analysis } from "@/engine/agents/analyze";
import { partsOf, type ModelClient, type ModelReply, type ModelRequest } from "@/engine/model";
import type { AgentName, MovieRef, ReviewIssue } from "@/engine/types";
import { FAKE_PRICES, FakeSource, textReply, toolReply } from "@/providers/fake/fakes";
import { cue, toSrt } from "./cues";
import { analysisOf, hebrewFor } from "./episode";

// An invented movie of two thousand lines, and a model that answers whatever part of it is asked about.

export const movieRef: MovieRef = { imdb: "tt1000009", kind: "movie", year: 2016 };
export const movie = { title: "Harbor Lantern", target: movieRef };

const SCENE = 40;
export const movieCues = Array.from({ length: 2000 }, (_, i) => cue(i + 1, i * 3000 + (i % 7) * 90, i * 3000 + 2000, `Line ${i + 1}`));

export const movieSource = new FakeSource({
  series: [],
  episodes: [],
  movies: [{ imdb: movieRef.imdb, name: movie.title, year: "2016", poster: null, description: "A lamp goes out." }],
  subtitles: [
    { file: { id: "movie", lang: "eng", fileName: "Harbor.Lantern.2016.BluRay.srt", url: "https://subs5.strem.io/m" }, ref: movieRef, text: toSrt(movieCues) },
  ],
});

/** Every tenth line needs a correction, once. */
export const correctedCues = movieCues.filter(({ index }) => index % 10 === 0).map(({ index }) => index);

function analysisFor(first: number, last: number): Analysis {
  const ends = Array.from({ length: Math.ceil((last - first + 1) / SCENE) }, (_, i) => Math.min(first + (i + 1) * SCENE - 1, last));
  const scenes = ends.map((end, i) => ({ first: i === 0 ? first : ends[i - 1]! + 1, last: end, summary: `Up to ${end}` }));
  return { ...analysisOf(movieCues), scenes, cues: analysisOf(movieCues.slice(first - 1, last)).cues };
}

const range = (text: string): [number, number] => {
  const found = /cues (\d+) to (\d+)/.exec(text);
  if (!found) throw new Error(`No range in ${text.slice(0, 200)}`);
  return [Number(found[1]), Number(found[2])];
};

export class MovieModel implements ModelClient {
  readonly prices = FAKE_PRICES;
  /** Only what was answered. */
  readonly calls: { agent: AgentName; request: ModelRequest }[] = [];
  /** Breaks the connection once, at this call of this agent. */
  breakAt: { agent: AgentName; call: number } | null = null;

  async send(agent: AgentName, request: ModelRequest): Promise<ModelReply> {
    const before = this.calls.filter((call) => call.agent === agent).length;
    if (this.breakAt?.agent === agent && this.breakAt.call === before + 1) {
      this.breakAt = null;
      throw new Error("killed");
    }
    const reply = this.answer(agent, request);
    this.calls.push({ agent, request: { ...request, messages: structuredClone(request.messages) } });
    return reply;
  }

  private answer(agent: AgentName, { messages }: ModelRequest): ModelReply {
    const texts = partsOf(messages[0]).map(({ text }) => text);
    const last = texts.at(-1) ?? "";
    if (agent === "locate") {
      if (messages.length === 1) return toolReply([{ name: "inspect_subtitle", input: { fileId: "movie" } }]);
      const input = { outcome: "found", explanation: "The name and year match.", fileId: "movie", evidence: "confirmed" };
      return toolReply([{ name: "submit_choice", input }]);
    }
    if (agent === "analyze") return textReply(analysisFor(...range(last)));
    if (agent === "review") {
      const isCorrected = texts[0]?.includes("תוקן") ?? false;
      const [first, end] = range(last);
      const cues = isCorrected ? [] : correctedCues.filter((index) => index >= first && index <= end);
      const issues = cues.map((index): ReviewIssue => ({ cue: index, kind: "wording", severity: "low", reason: "Stiff", suggestion: null }));
      return textReply({ issues });
    }
    if (last.startsWith("Correct")) {
      const cues = [...last.matchAll(/^#(\d+)/gm)].map(([, index]) => Number(index));
      return textReply({ cues: cues.map((index) => ({ cue: index, lines: [`תוקן ${index}`], confidence: "high", note: null })) });
    }
    return textReply({ cues: hebrewFor(...range(last)) });
  }
}
