import { episodeName, type Episode } from "@/engine/episode";
import type { Library } from "@/engine/ports";
import { groupSeasons, MIN_QUERY_LENGTH, type Season, type SeriesCatalog, type SeriesSuggestion } from "@/lib/series";
import { chooseModel, COMPANIES, PROVIDER_IDS, type ModelChoice, type ProviderId } from "@/server/model-choice";
import { clean } from "./clean";
import type { Downloads } from "./downloads";
import type { Job, JobStore } from "./job";
import { detectCompany, problemWithKey, saveKey } from "./key";
import { Cancelled, type Choice, type Screen, type WorkResult } from "./screen";
import { canContinue, translateSeason, type Outcome, type SeasonResult, type Translator } from "./translator";

export type FlowOptions = {
  screen: Screen;
  /** The settings as the next start would find them. */
  readEnv: () => Record<string, string | undefined>;
  envFile: string;
  catalog: SeriesCatalog;
  library: Pick<Library, "list">;
  downloads: Downloads;
  jobs: JobStore;
  createTranslator: (choice: ModelChoice) => Translator;
};

type Series = { imdb: string; title: string };
/** What to translate. `isApproved` when the person has already agreed to pay for it. */
type Order = Job & { episodes: Season["episodes"]; isApproved: boolean };

const COMPANY_NAMES: Record<ProviderId, string> = { anthropic: "Anthropic", openai: "OpenAI", gemini: "Google" };
export const STOPPED = "Stopped. Your progress is saved. Run npm run terminal to continue.";
const NOT_SAVED = "Could not save to Downloads. The file is kept in data/subtitles.";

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
      await (order.episode === null ? this.translateSeason(order) : this.translateEpisode(order, order.episode));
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
    const { imdb, title, season, episode } = job;
    const name = clean(episode === null ? `${title}, season ${season}` : episodeName({ title, target: { imdb, season, episode } }));
    if (!(await screen.confirm(`Continue ${name}?`))) {
      await jobs.clear();
      return null;
    }
    const found = (await this.seasonsOf(job))?.find((option) => option.season === season);
    return found ? { ...job, episodes: found.episodes, isApproved: true } : null;
  }

  private async chooseOrder(): Promise<Order> {
    for (;;) {
      const series = await this.chooseSeries();
      const seasons = await this.seasonsOf(series);
      const order = seasons && (await this.chooseFrom(series, seasons));
      if (order) return order;
    }
  }

  private async chooseSeries(): Promise<Series> {
    const { screen, catalog } = this.options;
    for (;;) {
      const query = await screen.ask("Which series?", {
        placeholder: "Type a name",
        problem: (text) => (text.trim().length < MIN_QUERY_LENGTH ? "Type at least two letters." : undefined),
      });
      const found = await this.fromCatalog(() => catalog.suggestSeries(query.trim()));
      if (!found) continue;
      if (found.length === 0) {
        screen.warn("No series found. Try another name.");
        continue;
      }
      const nameOf = ({ name, year }: SeriesSuggestion) => clean(year ? `${name} (${year})` : name);
      const chosen = await screen.choose<SeriesSuggestion | null>("Which series?", [
        ...found.map((value) => ({ value, label: nameOf(value) })),
        { value: null, label: "Search again" },
      ]);
      if (chosen) return { imdb: chosen.imdb, title: chosen.name };
    }
  }

  /** Null when the person goes back to the series. */
  private async chooseFrom(series: Series, seasons: Season[]): Promise<Order | null> {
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

  private async translateEpisode(order: Order, number: number): Promise<void> {
    const { screen, jobs } = this.options;
    const episode = episodeOf(order, number);
    await jobs.save(jobOf(order));
    let outcome: Outcome;
    for (;;) {
      outcome = await screen.work(clean(episodeName(episode)), async (update) => resultOf(episode, await this.translate(episode, update)));
      if (outcome.kind !== "failed" || outcome.reason !== "account" || !(await this.replaceKey())) break;
    }
    if (outcome.kind === "failed") {
      if (!canContinue(outcome.reason)) await jobs.clear();
      return;
    }
    await jobs.clear();
    const success = outcome.kind === "already" ? "This episode is already translated." : "Episode translated successfully.";
    if (!(await screen.confirm(`${success} Save it to Downloads?`))) return screen.say("Kept in data/subtitles.");
    const file = await this.save(episode, outcome.srt, false);
    if (file) screen.say(`Saved to ${file}`);
    else screen.warn(NOT_SAVED);
  }

  private async translateSeason(order: Order): Promise<void> {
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

  private async approve({ episodes, isApproved }: Order): Promise<boolean> {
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

  private report({ title, episodes }: Order, { saved, failed, stoppedBy }: SeasonResult): void {
    const { screen, downloads } = this.options;
    if (stoppedBy === "failures") screen.warn("Stopped after 3 failures in a row. Your progress is saved.");
    const folder = downloads.folderOf(title);
    if (saved === episodes.length) return screen.say(`All ${count(saved)} are in ${folder}`);
    const reasons = failed.map(({ episode, message }) => `Episode ${episode}: ${message}`);
    const summary = saved === 0 ? "No episode was saved." : `${saved} of ${count(episodes.length)} are in ${folder}`;
    screen.warn([summary, ...reasons].join("\n"));
  }

  private translate(episode: Episode, onStep: (text: string) => void): Promise<Outcome> {
    if (!this.translator) throw new Error("Nothing can be translated before a key was chosen");
    return this.translator.translate(episode, onStep);
  }

  /** The path of the file, or null when it could not be written. */
  private async save(episode: Episode, srt: string, inSeriesFolder: boolean): Promise<string | null> {
    try {
      return await this.options.downloads.save(episode, srt, { inSeriesFolder });
    } catch (error) {
      console.error("A file could not be saved:", error);
      return null;
    }
  }
}

const jobOf = ({ imdb, title, season, episode }: Order): Job => ({ imdb, title, season, episode });
const episodeOf = ({ imdb, title, season }: Order, episode: number): Episode => ({ title, target: { imdb, season, episode } });
const resultOf = (episode: Episode, outcome: Outcome): WorkResult<Outcome> =>
  outcome.kind === "failed"
    ? { text: outcome.message, isOk: false, value: outcome }
    : { text: clean(`${episodeName(episode)} is ready`), isOk: true, value: outcome };
