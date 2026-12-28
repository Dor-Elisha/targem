import { RUN_CAP_USD } from "@/engine/budget";
import type { Episode } from "@/engine/episode";
import { newRun } from "@/engine/new-run";
import { advanceRun } from "@/engine/pipeline";
import type { EngineDeps, RunStore } from "@/engine/ports";
import { OWNER, type RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";
import type { Kv } from "@/providers/kv";
import type { Access, Guest } from "./access";

export type Person = { kind: "owner" } | { kind: "guest"; guest: Guest };
export type StartResult = { ok: true; id: string } | { ok: false; activeId: string | null; error: string };

/** What pages and routes need, whether runs are real or replayed. */
export interface Runs {
  start(episode: Episode): Promise<StartResult>;
  resume(id: string): Promise<StartResult>;
  get(id: string): Promise<RunRecord | null>;
  list(): Promise<RunRecord[]>;
  events(id: string, from?: number): Promise<RunEvent[]>;
}

type Options = {
  runs: RunStore;
  access: Access;
  kv: Kv;
  createDeps: () => EngineDeps;
  /** Gets `advance` called until the run is done, without waiting for it. */
  launch: (runId: string) => Promise<void>;
};

/** Longer than any slice may take. A run that stays silent for this long was cut off. */
const LOCK_SECONDS = 600;

const personLock = (startedBy: string) => `lock:by:${startedBy}`;
const seriesLock = (imdb: string) => `lock:series:${imdb}`;
const idOf = (person: Person) => (person.kind === "owner" ? OWNER : person.guest.id);
const refuse = (error: string, activeId: string | null = null): StartResult => ({ ok: false, activeId, error });

/** Decides who may run what, and does the work of a run slice by slice. */
export class RunManager {
  constructor(private readonly options: Options) {}

  /** Everything one person may see and do. */
  as(person: Person): Runs {
    const { runs } = this.options;
    const canSee = (run: RunRecord) => person.kind === "owner" || run.startedBy === person.guest.id;
    const find = async (id: string) => {
      const run = await runs.get(id);
      return run && canSee(run) ? run : null;
    };
    return {
      start: (episode) => this.begin(newRun(episode, idOf(person)), person),
      resume: async (id) => this.resume(await find(id), person),
      get: async (id) => {
        const run = await find(id);
        return run && ((await this.withLiveStatus([run]))[0] ?? null);
      },
      list: async () => this.withLiveStatus((await runs.list()).filter(canSee)),
      events: async (id, from) => ((await find(id)) ? runs.events(id, from) : []),
    };
  }

  /** Does the next piece of work. True when nothing is left to do. */
  async advance(id: string, isFirst: boolean): Promise<boolean> {
    const { runs, access, createDeps } = this.options;
    const run = await runs.get(id);
    if (!run || !(await this.renew(run))) return true;
    const { isDone } = await advanceRun(createDeps(), id, { isFirst });
    if (isDone) await this.release(run);
    // The first slice ends when the subtitles were found. From here on the episode costs something.
    else if (run.startedBy !== OWNER) await access.charge(run.startedBy, id);
    return isDone;
  }

  /** Frees the place of a run that failed in an unexpected way, so that it can be resumed at once. */
  async abandon(id: string): Promise<void> {
    const run = await this.options.runs.get(id);
    if (run) await this.release(run);
  }

  private async resume(run: RunRecord | null, person: Person): Promise<StartResult> {
    if (!run || run.status === "uploaded") return refuse("This run cannot be resumed");
    const isOverLimit = run.stop?.reason === "budget";
    if (isOverLimit && person.kind === "guest") return refuse("This episode needs more work than one run allows");
    const capUsd = isOverLimit ? run.spentUsd + RUN_CAP_USD : run.capUsd;
    return this.begin({ ...run, capUsd, status: "running", stop: null }, person);
  }

  private async begin(run: RunRecord, person: Person): Promise<StartResult> {
    const { runs, access, kv, createDeps, launch } = this.options;
    // Fails here when a setting is missing, before anything is stored.
    createDeps();
    const lock = { onlyIfNew: true, ttlSeconds: LOCK_SECONDS };
    if (!(await kv.set(personLock(run.startedBy), run.id, lock))) {
      return refuse("Another episode is being translated", await kv.get(personLock(run.startedBy)));
    }
    try {
      if (!(await kv.set(seriesLock(run.target.imdb), run.id, lock))) {
        await this.release(run);
        return refuse("This series is being translated right now. Try again in a few minutes");
      }
      // Checked while holding the place, so two requests cannot both take the last episode.
      if (person.kind === "guest" && !(await access.canUse(person.guest, run.id))) {
        await this.release(run);
        return refuse("You have used all your episodes");
      }
      await runs.save(run);
      await launch(run.id);
      return { ok: true, id: run.id };
    } catch (error) {
      await this.release(run);
      throw error;
    }
  }

  /** False when another run has taken the place of this one in the meantime. */
  private async renew(run: RunRecord): Promise<boolean> {
    const { kv } = this.options;
    const keys = [personLock(run.startedBy), seriesLock(run.target.imdb)];
    const holders = await kv.getMany(keys);
    if (holders.some((holder) => holder !== null && holder !== run.id)) return false;
    await Promise.all(keys.map((key) => kv.set(key, run.id, { ttlSeconds: LOCK_SECONDS })));
    return true;
  }

  private async release(run: RunRecord): Promise<void> {
    const { kv } = this.options;
    await kv.release(personLock(run.startedBy), run.id);
    await kv.release(seriesLock(run.target.imdb), run.id);
  }

  /** A stored run that says "running" but holds no place was cut off. */
  private async withLiveStatus(runs: RunRecord[]): Promise<RunRecord[]> {
    const running = runs.filter((run) => run.status === "running");
    const holders = await this.options.kv.getMany(running.map((run) => personLock(run.startedBy)));
    return runs.map((run) => {
      const isLeftOver = run.status === "running" && holders[running.indexOf(run)] !== run.id;
      return isLeftOver ? { ...run, status: "interrupted" } : run;
    });
  }
}
