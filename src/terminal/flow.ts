import type { Library } from "@/engine/ports";
import { isMovie, videoName, type Episode, type Movie, type Video } from "@/engine/video";
import {
  checkMovie,
  isBlocked,
  MOVIE_NOTES,
  MOVIE_PATIENCE,
  suggestTitles,
  yearOf,
  type MovieCatalog,
  type Suggestion,
} from "@/lib/movies";
import { groupSeasons, MIN_QUERY_LENGTH, type Season, type SeriesCatalog } from "@/lib/series";
import { chooseModel, COMPANIES, PROVIDER_IDS, type ModelChoice, type ProviderId } from "@/server/model-choice";
import { clean } from "./clean";
import type { Downloads } from "./downloads";
import type { Job, JobStore, SeriesJob } from "./job";
import { detectCompany, problemWithKey, saveKey } from "./key";
import { Cancelled, type Choice, type Screen, type WorkResult } from "./screen";
import { canContinue, translateSeason, type Outcome, type SeasonResult, type Translator } from "./translator";

export type FlowOptions = {
  screen: Screen;
  /** The settings as the next start would find them. */
  readEnv: () => Record<string, string | undefined>;
  envFile: string;
  catalog: SeriesCatalog & MovieCatalog;
  library: Pick<Library, "list">;
  downloads: Downloads;
  jobs: JobStore;
  createTranslator: (choice: ModelChoice) => Translator;
};

type Series = { imdb: string; title: string };
/** What to translate. `isApproved` when the person has already agreed to pay for it. */
type SeriesOrder = SeriesJob & { episodes: Season["episodes"]; isApproved: boolean };
type Order = SeriesOrder | Movie;

const COMPANY_NAMES: Record<ProviderId, string> = { anthropic: "Anthropic", openai: "OpenAI", gemini: "Google" };
export const STOPPED = "Stopped. Your progress is saved. Run npm run terminal to continue.";
const NOT_SAVED = "Could not save to Downloads. The file is kept in data/subtitles.";

const kindNames = { series: "series", movie: "movie" };

/** For example "Quiet Harbor (series, 2024)". */
function labelOf({ name, year, kind }: Suggestion): string {
  const details = [kind && kindNames[kind], year].filter(Boolean).join(", ");
  return clean(details ? `${name} (${details})` : name);
}

const count = (number: number) => `${number} ${number === 1 ? "episode" : "episodes"}`;

/** The conversation from the key to the finished files. */
export async function runFlow(options: FlowOptions): Promise<void> {
  const { screen, jobs } = options;
  screen.open("Targem", "Translates subtitles to Hebrew.");
  try {
    await new Flow(options).run();
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error;
  }
  screen.close((await jobs.load()) ? STOPPED : "Goodbye.");
}

class Flow {
  private translator: Translator | undefined;
  private key: ModelChoice | undefined;

  constructor(private readonly options: FlowOptions) {}

  async run(): Promise<void> {
    const { screen } = this.options;
    this.useKey(await this.findKey());
    let order = await this.unfinished();
    for (;;) {
      order ??= await this.chooseOrder();
      if ("target" in order) await this.translateOne(order, { title: order.title, ...order.target });
      else if (order.episode === null) await this.translateSeason(order);
      else await this.translateOne(episodeOf(order, order.episode), jobOf(order));
      order = null;
      const isMore = await screen.choose("What next?", [
        { value: true, label: "Translate something else" },
        { value: false, label: "Exit" },
      ]);
      if (!isMore) return;
    }
  }

  // The key

  private useKey(choice: ModelChoice): void {
    this.key = choice;
    this.translator = this.options.createTranslator(choice);
  }

  private async findKey(): Promise<ModelChoice> {
    const { screen, readEnv } = this.options;
    const env = readEnv();
    const found = PROVIDER_IDS.flatMap((id) => chooseModel(env, id) ?? []);
    const [first] = found;
    if (!first) return this.askForKey();
    const choice =
      found.length === 1
        ? first
        : await screen.choose(
            "Which key should be used?",
            found.map((value) => ({ value, label: COMPANY_NAMES[value.provider] })),
          );
    screen.say(`Using your ${COMPANY_NAMES[choice.provider]} key.`);
    return choice;
  }

  private async askForKey(): Promise<ModelChoice> {
    const { screen, readEnv, envFile } = this.options;
    const key = (await screen.secret("Paste your API key (Anthropic, OpenAI or Google)", problemWithKey)).trim();
    const provider =
      detectCompany(key) ??
      (await screen.choose(
        "Which company is this key from?",
        PROVIDER_IDS.map((value) => ({ value, label: COMPANY_NAMES[value] })),
      ));
    if (await screen.confirm("Save the key on this computer, so you don't need to paste it again?", { initial: false })) {
      await saveKey(envFile, provider, key);
      screen.say("Saved in .env.local");
      if (chooseModel(readEnv(), provider)?.apiKey !== key) {
        screen.warn(`Your shell also sets ${COMPANIES[provider].keyName}, and that key will be used next time. Remove it there.`);
      }
    }
    const env = { ...readEnv(), [COMPANIES[provider].keyName]: key };
    // A chosen model belongs to the company it was chosen for.
    if (this.key && this.key.provider !== provider) env.TARGEM_MODEL = undefined;
    const choice = chooseModel(env, provider);
    if (!choice) throw new Error("A key that was accepted is empty");
    return choice;
  }

  /** After a key was refused. False when the person does not want to go on. */
  private async replaceKey(): Promise<boolean> {
    if (!(await this.options.screen.confirm("Paste another key?"))) return false;
    this.useKey(await this.askForKey());
    return true;
  }

  // What to translate

  private async unfinished(): Promise<Order | null> {
    const { screen, jobs } = this.options;
    const job = await jobs.load();
    if (!job) return null;
    if ("kind" in job) {
      const { title, ...target } = job;
      if (await screen.confirm(`Continue ${clean(videoName({ title, target }))}?`)) return { title, target };
      await jobs.clear();
      return null;
    }
    const { imdb, title, season, episode } = job;
    const name = clean(episode === null ? `${title}, season ${season}` : videoName({ title, target: { imdb, season, episode } }));
    if (!(await screen.confirm(`Continue ${name}?`))) {
      await jobs.clear();
      return null;
    }
    const found = (await this.seasonsOf(job))?.find((option) => option.season === season);
    return found ? { ...job, episodes: found.episodes, isApproved: true } : null;
  }

  private async chooseOrder(): Promise<Order> {
    for (;;) {
      const { imdb, name, year, kind } = await this.chooseTitle();
      if (kind === "movie") {
        const movie: Movie = { title: name, target: { imdb, kind, year: yearOf(year) } };
        if (await this.mayTranslate(movie)) return movie;
        continue;
      }
      const series = { imdb, title: name };
      const seasons = await this.seasonsOf(series);
      const order = seasons && (await this.chooseFrom(series, seasons));
      if (order) return order;
    }
  }

  /** Tells what is known about the subtitles of a movie. False when it cannot be translated, or the person does not want to. */
  private async mayTranslate({ target }: Movie): Promise<boolean> {
    const { screen, catalog, library } = this.options;
    const status = await checkMovie(target, { movies: catalog, listFinished: () => library.list() });
    if (status === "finished") return true;
    if (isBlocked(status)) {
      screen.warn(MOVIE_NOTES[status].join(" "));
      return false;
    }
    if (status !== "ready") {
      const offer = status === "hebrew" ? "Translate it anyway?" : "Try to translate it anyway?";
      if (!(await screen.confirm(`${MOVIE_NOTES[status][0]} ${offer}`))) return false;
    }
    screen.say(MOVIE_PATIENCE.join(" "));
    return true;
  }

  private async chooseTitle(): Promise<Suggestion> {
    const { screen, catalog } = this.options;
    for (;;) {
      const query = await screen.ask("Which series or movie?", {
        placeholder: "Type a name",
        problem: (text) => (text.trim().length < MIN_QUERY_LENGTH ? "Type at least two letters." : undefined),
      });
      const found = await this.fromCatalog(() => suggestTitles(query.trim(), catalog, catalog));
      if (!found) continue;
      if (found.length === 0) {
        screen.warn("No series or movies found. Try another name.");
        continue;
      }
      const chosen = await screen.choose<Suggestion | null>("Which series or movie?", [
        ...found.map((value) => ({ value, label: labelOf(value) })),
        { value: null, label: "Search again" },
      ]);
      if (chosen) return chosen;
    }
  }

  /** Null when the person goes back to the series. */
  private async chooseFrom(series: Series, seasons: Season[]): Promise<SeriesOrder | null> {
    const { screen } = this.options;
    for (;;) {
      const chosen = await screen.choose<Season | null>("Which season?", [
        ...seasons.map((value) => ({ value, label: `Season ${value.season}`, hint: count(value.episodes.length) })),
        { value: null, label: "Choose another series" },
      ]);
      if (!chosen) return null;
      const episode = await this.chooseScope(chosen);
      if (episode !== undefined) {
        return { ...series, season: chosen.season, episode, episodes: chosen.episodes, isApproved: false };
      }
    }
  }

  /** The number of an episode, null for the whole season, or undefined to go back. */
  private async chooseScope({ episodes }: Season): Promise<number | null | undefined> {
    const { screen } = this.options;
    for (;;) {
      const scope = await screen.choose("What should be translated?", [
        { value: "season", label: `The whole season (${count(episodes.length)})` },
        { value: "episode", label: "One episode" },
        { value: "back", label: "Go back" },
      ]);
      if (scope === "back") return undefined;
      if (scope === "season") return null;
      const choices: Choice<number | null>[] = episodes.map(({ episode, name, blockedBy }) => ({
        value: episode,
        label: clean(`${episode}. ${name}`),
        hint: blockedBy ? "already translated" : undefined,
      }));
      const episode = await screen.choose("Which episode?", [...choices, { value: null, label: "Go back" }], { isSearchable: true });
      if (episode !== null) return episode;
    }
  }

  /** The aired episodes, or null after telling the person that there are none. */
  private async seasonsOf({ imdb }: Pick<Series, "imdb">): Promise<Season[] | null> {
    const { screen, catalog, library } = this.options;
    const all = await this.fromCatalog(() => catalog.listAllEpisodes(imdb));
    if (!all) return null;
    const seasons = groupSeasons(all, { imdb, finished: await library.list(), now: new Date() });
    if (seasons.length > 0) return seasons;
    screen.warn("This series has no episodes that were aired.");
    return null;
  }

  private async fromCatalog<T>(read: () => Promise<T>): Promise<T | null> {
    try {
      return await read();
    } catch (error) {
      console.error("The series catalog failed:", error);
      this.options.screen.warn("The series catalog is not responding.");
      return null;
    }
  }

  // Translating

  private async translateOne(video: Video, job: Job): Promise<void> {
    const { screen, jobs } = this.options;
    await jobs.save(job);
    let outcome: Outcome;
    for (;;) {
      outcome = await screen.work(clean(videoName(video)), async (update) => resultOf(video, await this.translate(video, update)));
      if (outcome.kind !== "failed" || outcome.reason !== "account" || !(await this.replaceKey())) break;
    }
    if (outcome.kind === "failed") {
      if (!canContinue(outcome.reason)) await jobs.clear();
      return;
    }
    await jobs.clear();
    const kind = isMovie(video.target) ? "movie" : "episode";
    const success = outcome.kind === "already" ? `This ${kind} is already translated.` : `${capital(kind)} translated successfully.`;
    if (!(await screen.confirm(`${success} Save it to Downloads?`))) return screen.say("Kept in data/subtitles.");
    const file = await this.save(video, outcome.srt, false);
    if (file) screen.say(`Saved to ${file}`);
    else screen.warn(NOT_SAVED);
  }

  private async translateSeason(order: SeriesOrder): Promise<void> {
    const { jobs } = this.options;
    if (!(await this.approve(order))) return;
    await jobs.save(jobOf(order));
    const total: SeasonResult = { saved: 0, failed: [], stoppedBy: null };
    let left = order.episodes.map(({ episode }) => episodeOf(order, episode));
    for (;;) {
      const { saved, failed, stoppedBy } = await translateSeason(left, (episode) => this.translateAndSave(episode));
      total.saved += saved;
      total.failed.push(...failed);
      total.stoppedBy = stoppedBy;
      if (stoppedBy !== "account" || !(await this.replaceKey())) break;
      // The episode that met the refused key is tried again.
      const refused = total.failed.pop()?.episode;
      left = left.slice(left.findIndex(({ target }) => target.episode === refused));
    }
    if (!total.stoppedBy) await jobs.clear();
    this.report(order, total);
  }

  private async approve({ episodes, isApproved }: SeriesOrder): Promise<boolean> {
    const finished = episodes.filter(({ blockedBy }) => blockedBy).length;
    const left = episodes.length - finished;
    if (isApproved || left === 0) return true;
    const already = finished === 0 ? "" : `, and ${finished} ${finished === 1 ? "is" : "are"} already done`;
    const question = `${count(left)} will be translated${already}. Each one uses your API key, which is paid. Start?`;
    return this.options.screen.confirm(question, { initial: false });
  }

  private translateAndSave(episode: Episode): Promise<Outcome> {
    const name = `Episode ${episode.target.episode}`;
    return this.options.screen.work(name, async (update): Promise<WorkResult<Outcome>> => {
      const outcome = await this.translate(episode, (step) => update(`${name}: ${step}`));
      if (outcome.kind === "failed") return { text: `${name}: ${outcome.message}`, isOk: false, value: outcome };
      if (await this.save(episode, outcome.srt, true)) return { text: `${name} saved`, isOk: true, value: outcome };
      const value: Outcome = { kind: "failed", reason: "provider_error", message: NOT_SAVED };
      return { text: `${name}: ${NOT_SAVED}`, isOk: false, value };
    });
  }

  private report({ title, episodes }: SeriesOrder, { saved, failed, stoppedBy }: SeasonResult): void {
    const { screen, downloads } = this.options;
    if (stoppedBy === "failures") screen.warn("Stopped after 3 failures in a row. Your progress is saved.");
    const folder = downloads.folderOf(title);
    if (saved === episodes.length) return screen.say(`All ${count(saved)} are in ${folder}`);
    const reasons = failed.map(({ episode, message }) => `Episode ${episode}: ${message}`);
    const summary = saved === 0 ? "No episode was saved." : `${saved} of ${count(episodes.length)} are in ${folder}`;
    screen.warn([summary, ...reasons].join("\n"));
  }

  private translate(video: Video, onStep: (text: string) => void): Promise<Outcome> {
    if (!this.translator) throw new Error("Nothing can be translated before a key was chosen");
    return this.translator.translate(video, onStep);
  }

  /** The path of the file, or null when it could not be written. */
  private async save(video: Video, srt: string, inSeriesFolder: boolean): Promise<string | null> {
    try {
      return await this.options.downloads.save(video, srt, { inSeriesFolder });
    } catch (error) {
      console.error("A file could not be saved:", error);
      return null;
    }
  }
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const jobOf = ({ imdb, title, season, episode }: SeriesOrder): SeriesJob => ({ imdb, title, season, episode });
const episodeOf = ({ imdb, title, season }: SeriesOrder, episode: number): Episode => ({ title, target: { imdb, season, episode } });
const resultOf = (video: Video, outcome: Outcome): WorkResult<Outcome> =>
  outcome.kind === "failed"
    ? { text: outcome.message, isOk: false, value: outcome }
    : { text: clean(`${videoName(video)} is ready`), isOk: true, value: outcome };
