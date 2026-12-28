import { episodeName, isSameEpisode, type Episode } from "@/engine/episode";
import type { RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";
import type { Recording } from "@/recordings";
import type { NumberedEvent, Runs, StartResult } from "./run-manager";

type Clock = { now: () => number; wait: (ms: number) => Promise<void> };

/** The recorded run took over four minutes. Every wait is shortened by the same factor. */
export const REPLAY_MS = 40_000;

const RUN_ID = /^demo-([0-9a-z]{8})$/;

const systemClock: Clock = {
  now: Date.now,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * Plays a recorded run in a shorter time, with the original proportions. The id of a replay holds the moment it started, and everything
 * else follows from the clock. Nothing is stored, so any number of visitors can watch, each from the beginning.
 */
export class ReplayRuns implements Runs {
  private readonly recordedAt: number;
  /** When each event happened, in milliseconds from the start of the replay. */
  private readonly offsets: number[];

  constructor(
    private readonly recording: Recording,
    private readonly clock: Clock = systemClock,
  ) {
    this.recordedAt = Date.parse(recording.run.createdAt);
    const recorded = recording.events.map(({ at }) => Date.parse(at) - this.recordedAt);
    const scale = REPLAY_MS / Math.max(...recorded);
    this.offsets = recorded.map((offset) => Math.round(offset * scale));
  }

  async start({ target }: Episode): Promise<StartResult> {
    const { run } = this.recording;
    if (!isSameEpisode(target, run.target)) {
      return { ok: false, activeId: null, error: `Only ${episodeName(run)} is in the demo` };
    }
    return { ok: true, id: this.idOf(this.clock.now()) };
  }

  /** A replay never stops early, so there is nothing to resume. */
  async resume(): Promise<StartResult> {
    return { ok: false, activeId: null };
  }

  async get(id: string): Promise<RunRecord | null> {
    const startedAt = this.startOf(id);
    if (startedAt === null) return null;
    const run = { ...this.recording.run, id, createdAt: new Date(startedAt).toISOString() };
    const hasEnded = this.countPast(startedAt) === this.offsets.length;
    return hasEnded ? run : { ...run, status: "running", summary: null };
  }

  /** Only the original run. Replays belong to whoever started them. */
  async list(): Promise<RunRecord[]> {
    const original = await this.get(this.idOf(this.recordedAt));
    return original ? [original] : [];
  }

  async events(id: string): Promise<RunEvent[]> {
    const startedAt = this.startOf(id);
    if (startedAt === null) return [];
    return this.eventsFrom(startedAt).slice(0, this.countPast(startedAt));
  }

  async *follow(id: string, from = 0): AsyncGenerator<NumberedEvent> {
    const startedAt = this.startOf(id);
    if (startedAt === null) return;
    for (const [index, event] of this.eventsFrom(startedAt).entries()) {
      if (index < from) continue;
      const due = Date.parse(event.at);
      // A timer may fire slightly early.
      while (this.clock.now() < due) await this.clock.wait(due - this.clock.now());
      yield { id: index, event };
    }
  }

  private idOf(startedAt: number): string {
    return `demo-${startedAt.toString(36)}`;
  }

  private startOf(id: string): number | null {
    const encoded = RUN_ID.exec(id)?.[1];
    const startedAt = encoded === undefined ? NaN : parseInt(encoded, 36);
    return startedAt <= this.clock.now() ? startedAt : null;
  }

  private countPast(startedAt: number): number {
    const elapsed = this.clock.now() - startedAt;
    return this.offsets.filter((offset) => offset <= elapsed).length;
  }

  private eventsFrom(startedAt: number): RunEvent[] {
    return this.recording.events.map((event, index) => ({
      ...event,
      at: new Date(startedAt + (this.offsets[index] ?? 0)).toISOString(),
    }));
  }
}
