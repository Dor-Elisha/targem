import { z } from "zod";
import type { Analysis } from "@/engine/agents/analyze";
import type { TranslatedCue } from "@/engine/agents/translate";
import { partsOf, type ModelClient, type ModelMessage, type ModelReply, type ModelRequest } from "@/engine/model";
import type { EngineDeps, GlossaryStore, RunStore } from "@/engine/ports";
import { episodeRefSchema, type AgentName, type EpisodeRef, type MovieRef, type ReviewIssue } from "@/engine/types";
import { yearOf } from "@/lib/movies";
import { FAKE_PRICES, FakeLibrary, FakeSource, textReply, toolReply } from "./fakes";

// A small invented series, and a few movies, that let the whole app run without a key, a network or a cost.

const SERIES = [
  { id: "tt0000001", name: "Quiet Harbor", year: "2024", seasons: [12, 8] },
  { id: "tt0000002", name: "The Quiet Hours", year: "2019", seasons: [6] },
];
/** One movie for every answer to the question of what subtitles exist for it. Null: the library does not answer. */
const MOVIES: { id: string; name: string; year: string | null; langs: string[] | null }[] = [
  { id: "tt0000101", name: "Harbor Lantern", year: "2016", langs: ["eng"] },
  { id: "tt0000102", name: "Lantern Bay", year: "2018", langs: ["eng", "heb"] },
  { id: "tt0000103", name: "Lantern Winter", year: "2021", langs: ["heb"] },
  { id: "tt0000104", name: "The Last Lantern", year: null, langs: [] },
  { id: "tt0000105", name: "Lantern Street", year: "2012", langs: null },
];
/** Shows an episode that is translated from another language. */
const EPISODE_IN_SPANISH = 11;
/** Shows what happens when an episode cannot be translated. */
const EPISODE_WITHOUT_SUBTITLES = 12;
const THINKING_MS = 120;
const FIRST_SCENE_END = 12;
const WRONG_CUE = 5;

type Line = { start: number; english: string; spanish: string; hebrew: string };

const dialogue: Line[] = [
  { start: 4, english: "The lamp went out again.", spanish: "La lámpara se apagó otra vez.", hebrew: "המנורה כבתה שוב." },
  { start: 7, english: "That's the third night in a row.", spanish: "Es la tercera noche seguida.", hebrew: "זה הלילה השלישי ברצף." },
  { start: 11, english: "Someone is doing it on purpose.", spanish: "Alguien lo hace a propósito.", hebrew: "מישהו עושה את זה בכוונה." },
  { start: 15, english: "Or the wiring is older than both of us.", spanish: "O los cables son más viejos que nosotros.", hebrew: "או שהחיווט זקן יותר משנינו." },
  { start: 20, english: "Are you coming down to the pier?", spanish: "¿Bajas al muelle?", hebrew: "אתה יורד למזח?" },
  { start: 24, english: "Not until I find the spare key.", spanish: "No hasta que encuentre la llave de repuesto.", hebrew: "רק אחרי שאמצא את המפתח הרזרבי." },
  { start: 28, english: "Captain Orr had it yesterday.", spanish: "El capitán Orr la tenía ayer.", hebrew: "הוא היה אצל קפטן אור אתמול." },
  { start: 32, english: "Then he can explain this scratch.", spanish: "Entonces que explique este arañazo.", hebrew: "אז שהוא יסביר את השריטה הזאת." },
  { start: 37, english: "It looks fresh.", spanish: "Parece reciente.", hebrew: "היא נראית טרייה." },
  { start: 40, english: "Did you hear the tide bell?", spanish: "¿Oíste la campana de la marea?", hebrew: "שמעת את פעמון הגאות?" },
  { start: 44, english: "Nobody rings it at this hour.", spanish: "Nadie la toca a esta hora.", hebrew: "אף אחד לא מצלצל בו בשעה כזאת." },
  { start: 48, english: "Somebody just did.", spanish: "Alguien acaba de hacerlo.", hebrew: "מישהו צלצל עכשיו." },
  { start: 63, english: "Hello? Is anyone here?", spanish: "¿Hola? ¿Hay alguien aquí?", hebrew: "הלו? יש פה מישהו?" },
  { start: 67, english: "Stay where you are!", spanish: "¡Quédate donde estás!", hebrew: "לא לזוז!" },
  { start: 70, english: "Easy. I only came for my coat.", spanish: "Tranquilos. Solo vine por mi abrigo.", hebrew: "רגע, רגע. באתי רק לקחת את המעיל." },
  { start: 75, english: "At two in the morning?", spanish: "¿A las dos de la mañana?", hebrew: "בשתיים בלילה?" },
  { start: 79, english: "It's a cold night.", spanish: "Es una noche fría.", hebrew: "הלילה קר." },
  { start: 82, english: "Your coat is dry, Captain.", spanish: "Su abrigo está seco, capitán.", hebrew: "המעיל שלך יבש, קפטן." },
  { start: 86, english: "And it has been raining for hours.", spanish: "Y lleva horas lloviendo.", hebrew: "ויורד גשם כבר שעות." },
  { start: 91, english: "So you never left the tower.", spanish: "Así que nunca salió de la torre.", hebrew: "אז לא יצאת מהמגדל." },
  { start: 95, english: "You always were too clever, Mira.", spanish: "Siempre fuiste demasiado lista, Mira.", hebrew: "תמיד היית חכמה מדי, מירה." },
  { start: 100, english: "Give me the key.", spanish: "Deme la llave.", hebrew: "תן לי את המפתח." },
  { start: 103, english: "Come and see what it opens first.", spanish: "Primero vengan a ver qué abre.", hebrew: "קודם בואו תראו מה הוא פותח." },
  { start: 108, english: "Tomas, bring the light.", spanish: "Tomas, trae la luz.", hebrew: "תומאס, תביא את הפנס." },
];

function stamp(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `00:${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)},000`;
}

const subtitlesIn = (language: "english" | "spanish") =>
  dialogue
    .map((line, i) => `${i + 1}\n${stamp(line.start)} --> ${stamp(line.start + 3)}\n${line[language]}\n`)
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
  originalLanguage: "eng",
  sourceIsOriginal: false,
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

const requestSchema = episodeRefSchema.extend({ title: z.string() });

/** The request ends with the chosen episode as JSON. */
function requestedEpisode(text: string) {
  const { title, ...target } = requestSchema.parse(JSON.parse(text.slice(text.indexOf("{"))));
  return { title, target };
}

const fileIdOf = ({ imdb, season, episode }: EpisodeRef) => `demo-${imdb}-${season}-${episode}`;

const movieFileId = (imdb: string, lang: string) => `demo-${imdb}-${lang}`;

function locateMovieReply(imdb: string, isFirst: boolean): ModelReply {
  const fileId = movieFileId(imdb, "eng");
  if (isFirst) return toolReply([{ name: "inspect_subtitle", input: { fileId } }]);
  const explanation = "The file name carries the same name and year.";
  return toolReply([{ name: "submit_choice", input: { outcome: "found", explanation, fileId, evidence: "confirmed" } }]);
}

function locateReply(messages: ModelMessage[]): ModelReply {
  const request = partsOf(messages[0])[0]?.text ?? "";
  const movie = MOVIES.find(({ id }) => request.includes(`"imdb":"${id}"`));
  if (movie) return locateMovieReply(movie.id, messages.length === 1);
  const { title, target } = requestedEpisode(request);
  const fileId = fileIdOf(target);
  const submit = (input: Record<string, unknown>) => toolReply([{ name: "submit_choice", input }]);

  switch (messages.filter((message) => message.role === "assistant").length) {
    case 0:
      return toolReply([{ name: "search_series", input: { title } }]);
    case 1:
      return toolReply([
        { name: "list_episodes", input: { imdb: target.imdb, season: target.season } },
        { name: "list_subtitles", input: target },
      ]);
    case 2:
      if (target.episode !== EPISODE_WITHOUT_SUBTITLES) return toolReply([{ name: "inspect_subtitle", input: { fileId } }]);
      return submit({
        outcome: "no_subtitles",
        explanation: `Episode ${target.episode} has no subtitles yet.`,
        source: null,
        kitsuId: null,
        fileId: null,
        evidence: null,
      });
    default:
      return submit({
        outcome: "found",
        explanation: "The file name carries the same episode number.",
        source: target,
        kitsuId: null,
        fileId,
        evidence: "confirmed",
      });
  }
}

function translateReply(request: string): ModelReply {
  if (request.startsWith("Correct")) return textReply({ cues: [corrected] });
  const isFirst = request.startsWith("Translate scene 1,");
  const cues = translation.filter(({ cue }) => (cue <= FIRST_SCENE_END) === isFirst);
  return textReply({ cues });
}

class InventedModel implements ModelClient {
  readonly prices = FAKE_PRICES;

  constructor(private readonly think: () => Promise<void>) {}

  async send(agent: AgentName, { messages }: ModelRequest): Promise<ModelReply> {
    await this.think();
    const texts = partsOf(messages[0]).map(({ text }) => text);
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

/** Everything the app needs, with nothing real behind it. */
export function createInventedDeps(stores: { runs: RunStore; glossaries: GlossaryStore }, thinkingMs = THINKING_MS) {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const episodes = SERIES.flatMap(({ id, seasons }) =>
    seasons.flatMap((length, i) =>
      Array.from({ length }, (_, k) => ({
        imdb: id,
        season: i + 1,
        episode: k + 1,
        name: `Episode ${k + 1}`,
        released: "2024-01-01",
      })),
    ),
  );
  const movieFiles = MOVIES.flatMap(({ id, name, year, langs }) =>
    (langs ?? []).map((lang) => {
      const ref: MovieRef = { imdb: id, kind: "movie", year: yearOf(year) };
      const fileName = `${name.replaceAll(" ", ".")}.${year}.BluRay.srt`;
      const file = { id: movieFileId(id, lang), lang, fileName, url: `https://subs.strem.io/${movieFileId(id, lang)}` };
      return { ref, text: subtitlesIn("english"), file };
    }),
  );
  const source = new FakeSource({
    movies: MOVIES.map(({ id, name, year, langs }) => ({
      imdb: id,
      name,
      year,
      poster: null,
      isUnreachable: langs === null,
    })),
    series: SERIES.map(({ id, name, year }) => ({ source: "imdb", id, name, year, episodes: null })),
    episodes,
    subtitles: [
      ...movieFiles,
      ...episodes
        .filter(({ episode }) => episode !== EPISODE_WITHOUT_SUBTITLES)
        .map(({ imdb, season, episode }) => {
          const ref = { imdb, season, episode };
          const id = fileIdOf(ref);
          const isSpanish = episode === EPISODE_IN_SPANISH;
          const text = subtitlesIn(isSpanish ? "spanish" : "english");
          return { ref, text, file: { id, lang: isSpanish ? "spa" : "eng", fileName: `${id}.srt`, url: `https://subs.strem.io/${id}` } };
        }),
    ],
  });
  return { ...stores, wait, source, library: new FakeLibrary(), model: new InventedModel(() => wait(thinkingMs)) } satisfies EngineDeps;
}
