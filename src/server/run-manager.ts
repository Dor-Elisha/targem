import { RUN_CAP_USD } from "@/engine/budget";
import type { Episode } from "@/engine/episode";
import { runPipeline } from "@/engine/pipeline";
import type { EngineDeps, RunStore } from "@/engine/ports";
import type { RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";

export type StartResult = { ok: true; id: string } | { ok: false; activeId: string | null; error?: string };
export type NumberedEvent = { id: number; event: RunEvent };

/** What pages and routes need, whether runs are real or replayed. */
export type Runs = Pick<RunManager, "start" | "resume" | "get" | "list" | "events" | "follow">;

/** The run in progress. Its list starts with the stored events, so positions match the file. */
class ActiveRun {
  readonly events: RunEvent[] = [];
  id: string | null = null;
  done = false;
  private signal = Promise.withResolvers<void>();

  constructor(readonly prepared: Promise<string | null>) {}

  get changed(): Promise<void> {
    return this.signal.promise;
  }

  add(event: RunEvent): void {
    this.events.push(event);
    this.notify();
  }

  finish(): void {
    this.done = true;
    this.notify();
  }

  private notify(): void {
    this.signal.resolve();
    this.signal = Promise.withResolvers<void>();
  }
}

/** Runs one episode at a time and lets any number of pages follow it. */
export class RunManager {
  private active: ActiveRun | null = null;

  constructor(
    private readonly runs: RunStore,
    private readonly createDeps: () => EngineDeps,
  ) {}

  start(episode: Episode): Promise<StartResult> {
    return this.claim(() => this.runs.create(episode));
  }

  /** Fails with no active id when the run is unknown or already uploaded. */
  resume(id: string): Promise<StartResult> {
    return this.claim(async () => {
      const run = await this.runs.get(id);
      if (!run || run.status === "uploaded") return null;
      const capUsd = run.stop?.reason === "budget" ? run.spentUsd + RUN_CAP_USD : run.capUsd;
      const resumed: RunRecord = { ...run, capUsd, status: "running", stop: null };
      await this.runs.save(resumed);
      return resumed;
    });
  }

  async get(id: string): Promise<RunRecord | null> {
    const run = await this.runs.get(id);
    return run && this.withLiveStatus(run);
  }

  async list(): Promise<RunRecord[]> {
    return (await this.runs.list()).map((run) => this.withLiveStatus(run));
  }

  events(id: string): Promise<RunEvent[]> {
    return this.runs.events(id);
  }

  /** Yields the events of a run from a position on. For the active run it goes on until the run ends. */
  async *follow(id: string, from = 0): AsyncGenerator<NumberedEvent> {
    const { active } = this;
    const live = active?.id === id ? active : null;
    const events = live?.events ?? (await this.runs.events(id));
    let next = from;
    for (;;) {
      for (let event = events[next]; event; event = events[next]) yield { id: next++, event };
      if (!live || live.done) return;
      await live.changed;
    }
  }

  private async claim(prepare: () => Promise<RunRecord | null>): Promise<StartResult> {
    if (this.active) return { ok: false, activeId: await this.active.prepared };
    const deps = this.createDeps();
    // Set before the first await, so a second request in the same moment finds it.
    const active = new ActiveRun(prepare().then((run) => run?.id ?? null));
    this.active = active;
    try {
      const id = await active.prepared;
      if (id === null) {
        this.active = null;
        return { ok: false, activeId: null };
      }
      active.events.push(...(await this.runs.events(id)));
      active.id = id;
      void this.execute(active, id, deps);
      return { ok: true, id };
    } catch (error) {
      this.active = null;
      throw error;
    }
  }

  private async execute(active: ActiveRun, id: string, deps: EngineDeps): Promise<void> {
    try {
      await runPipeline(deps, id, (event) => active.add(event));
    } catch (error) {
      // The record could not be written. It stays "running" on disk, which reads as interrupted.
      console.error(`Run ${id} could not be saved:`, error);
    } finally {
      this.active = null;
      active.finish();
    }
  }

  private withLiveStatus(run: RunRecord): RunRecord {
    const isLeftOver = run.status === "running" && this.active?.id !== run.id;
    return isLeftOver ? { ...run, status: "interrupted" } : run;
  }
}
