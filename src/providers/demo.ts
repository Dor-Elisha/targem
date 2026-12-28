import type Anthropic from "@anthropic-ai/sdk";
import type { Analysis } from "@/engine/agents/analyze";
import type { TranslatedCue } from "@/engine/agents/translate";
import type { EngineDeps, GlossaryStore, ModelClient, ModelParams, RunStore } from "@/engine/ports";
import type { AgentName, EpisodeRef, ReviewIssue } from "@/engine/types";
import { FakeAddon, FakeSource, textReply, toolReply } from "./fakes";

// A small invented series that lets the whole app run without a key, a network or a cost.

const IMDB = "tt0000001";
const TITLE = "Quiet Harbor";
const EPISODES = 12;
const THINKING_MS = 120;
const FIRST_SCENE_END = 12;
const WRONG_CUE = 5;

type Line = { start: number; english: string; hebrew: string };

const dialogue: Line[] = [
  { start: 4, english: "The lamp went out again.", hebrew: "המנורה כבתה שוב." },
  { start: 7, english: "That's the third night in a row.", hebrew: "זה הלילה השלישי ברצף." },
  { start: 11, english: "Someone is doing it on purpose.", hebrew: "מישהו עושה את זה בכוונה." },
  { start: 15, english: "Or the wiring is older than both of us.", hebrew: "או שהחיווט זקן יותר משנינו." },
  { start: 20, english: "Are you coming down to the pier?", hebrew: "אתה יורד למזח?" },
  { start: 24, english: "Not until I find the spare key.", hebrew: "רק אחרי שאמצא את המפתח הרזרבי." },
  { start: 28, english: "Captain Orr had it yesterday.", hebrew: "הוא היה אצל קפטן אור אתמול." },
  { start: 32, english: "Then he can explain this scratch.", hebrew: "אז שהוא יסביר את השריטה הזאת." },
  { start: 37, english: "It looks fresh.", hebrew: "היא נראית טרייה." },
  { start: 40, english: "Did you hear the tide bell?", hebrew: "שמעת את פעמון הגאות?" },
  { start: 44, english: "Nobody rings it at this hour.", hebrew: "אף אחד לא מצלצל בו בשעה כזאת." },
  { start: 48, english: "Somebody just did.", hebrew: "מישהו צלצל עכשיו." },
  { start: 63, english: "Hello? Is anyone here?", hebrew: "הלו? יש פה מישהו?" },
  { start: 67, english: "Stay where you are!", hebrew: "לא לזוז!" },
  { start: 70, english: "Easy. I only came for my coat.", hebrew: "רגע, רגע. באתי רק לקחת את המעיל." },
  { start: 75, english: "At two in the morning?", hebrew: "בשתיים בלילה?" },
  { start: 79, english: "It's a cold night.", hebrew: "הלילה קר." },
  { start: 82, english: "Your coat is dry, Captain.", hebrew: "המעיל שלך יבש, קפטן." },
  { start: 86, english: "And it has been raining for hours.", hebrew: "ויורד גשם כבר שעות." },
  { start: 91, english: "So you never left the tower.", hebrew: "אז לא יצאת מהמגדל." },
  { start: 95, english: "You always were too clever, Mira.", hebrew: "תמיד היית חכמה מדי, מירה." },
  { start: 100, english: "Give me the key.", hebrew: "תן לי את המפתח." },
  { start: 103, english: "Come and see what it opens first.", hebrew: "קודם בואו תראו מה הוא פותח." },
  { start: 108, english: "Tomas, bring the light.", hebrew: "תומאס, תביא את הפנס." },
];

function stamp(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `00:${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)},000`;
}

const subtitles = dialogue
  .map(({ start, english }, i) => `${i + 1}\n${stamp(start)} --> ${stamp(start + 3)}\n${english}\n`)
  .join("\n");

const translation = dialogue.map(
  ({ hebrew }, i): TranslatedCue => ({
    cue: i + 1,
    lines: [hebrew],
    confidence: i + 1 === 14 ? "low" : "high",
    note: i + 1 === 14 ? "לא ברור למי פונים" : null,
  }),
);
const corrected: TranslatedCue = { cue: WRONG_CUE, lines: ["את יורדת למזח?"], confidence: "high", note: null };

const issue: ReviewIssue = {
  cue: WRONG_CUE,
  kind: "gender",
  severity: "high",
  reason: "Tomas is speaking to Mira, and Mira is a woman",
  suggestion: "את יורדת למזח?",
};

const analysis: Analysis = {
  scenes: [
    { first: 1, last: FIRST_SCENE_END, summary: "Mira and Tomas find the lighthouse dark." },
    { first: FIRST_SCENE_END + 1, last: dialogue.length, summary: "They surprise Captain Orr in the tower." },
  ],
  cues: dialogue.map((_, i) => {
    const byTomas = [2, 4, 5, 10].includes(i + 1);
    return {
      cue: i + 1,
      speaker: byTomas ? "Tomas" : "Mira",
      addressee: byTomas ? "Mira" : null,
      about: null,
      speakerGender: byTomas ? "m" : "f",
      addresseeGender: byTomas ? "f" : "unknown",
      confidence: "high",
      meaning: null,
    };
  }),
  additions: {
    characters: [
      { source: "Mira", hebrew: "מירה", gender: "f", notes: "Keeps the lighthouse" },
      { source: "Captain Orr", hebrew: "קפטן אור", gender: "m", notes: "Harbor master" },
    ],
    terms: [{ source: "tide bell", hebrew: "פעמון הגאות" }],
  },
};

function requestedEpisode(text: string): EpisodeRef {
  const [, season, episode] = /S(\d+)E(\d+)/i.exec(text) ?? [];
  return { imdb: IMDB, season: Number(season ?? 1), episode: Number(episode ?? 1) };
}

function locateReply(messages: Anthropic.MessageParam[]): Anthropic.Message {
  const target = requestedEpisode(JSON.stringify(messages[0]));
  const fileId = `demo-${target.episode}`;
  const exists = target.season === 1 && target.episode <= EPISODES;
  const submit = (input: Record<string, unknown>) => toolReply([{ name: "submit_choice", input }]);

  switch (messages.filter((message) => message.role === "assistant").length) {
    case 0:
      return toolReply([{ name: "search_series", input: { title: TITLE } }]);
    case 1:
      return toolReply([
        { name: "list_episodes", input: { imdb: IMDB, season: target.season } },
        { name: "list_subtitles", input: target },
      ]);
    case 2:
      if (exists) return toolReply([{ name: "inspect_subtitle", input: { fileId } }]);
      return submit({
        outcome: "no_match",
        explanation: `${TITLE} has one season, so there is no season ${target.season}.`,
        title: null,
        target: null,
        source: null,
        kitsuId: null,
        fileId: null,
        evidence: null,
      });
    default:
      return submit({
        outcome: "found",
        explanation: "The file name carries the same episode number.",
        title: TITLE,
        target,
        source: target,
        kitsuId: null,
        fileId,
        evidence: "confirmed",
      });
  }
}

function translateReply(request: string): Anthropic.Message {
  if (request.startsWith("Correct")) return textReply({ cues: [corrected] });
  const isFirst = request.startsWith("Translate scene 1,");
  const cues = translation.filter(({ cue }) => (cue <= FIRST_SCENE_END) === isFirst);
  return textReply({ cues });
}

class DemoModel implements ModelClient {
  constructor(private readonly wait: EngineDeps["wait"]) {}

  async send(agent: AgentName, { messages }: ModelParams): Promise<Anthropic.Message> {
    await this.wait(THINKING_MS);
    const content = messages[0]?.content;
    const texts = Array.isArray(content) ? content.flatMap((block) => (block.type === "text" ? [block.text] : [])) : [];
    switch (agent) {
      case "locate":
        return locateReply(messages);
      case "analyze":
        return textReply(analysis);
      case "translate":
        return translateReply(texts.at(-1) ?? "");
      case "review": {
        const isFixed = texts[0]?.includes(corrected.lines.join());
        return textReply({ issues: isFixed ? [] : [issue] });
      }
      case "judge":
        throw new Error("The demo has no judge");
    }
  }
}

/** Everything the engine needs, with nothing real behind it. */
export function createDemoDeps(stores: { runs: RunStore; glossaries: GlossaryStore }): EngineDeps {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const refs = Array.from({ length: EPISODES }, (_, i): EpisodeRef => ({ imdb: IMDB, season: 1, episode: i + 1 }));
  const source = new FakeSource({
    series: [{ source: "imdb", id: IMDB, name: TITLE, year: "2024", episodes: null }],
    episodes: refs.map((ref) => ({ ...ref, name: `Episode ${ref.episode}`, released: null })),
    subtitles: refs.map((ref) => ({
      ref,
      text: subtitles,
      file: {
        id: `demo-${ref.episode}`,
        lang: "eng",
        fileName: `Quiet.Harbor.S01E${String(ref.episode).padStart(2, "0")}.srt`,
        url: `https://subs.strem.io/demo-${ref.episode}`,
      },
    })),
  });
  return { ...stores, wait, source, addon: new FakeAddon(), model: new DemoModel(wait) };
}
