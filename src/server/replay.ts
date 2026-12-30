import type { RunRecord } from "@/engine/run";
import type { RunEvent } from "@/engine/types";
import { isSameVideo, videoName, type Video } from "@/engine/video";
import type { Recording } from "@/recordings";
import type { Runs, StartResult } from "./run-manager";

/** The recorded run took over four minutes. Every wait is shortened by the same factor. */
export const REPLAY_MS = 40_000;

const RUN_ID = /^demo-([0-9a-z]{8})$/;

export const isReplay = (id: string): boolean => RUN_ID.test(id);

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
    private readonly now: () => number = Date.now,
  ) {
    this.recordedAt = Date.parse(recording.run.createdAt);
    const recorded = recording.events.map(({ at }) => Date.parse(at) - this.recordedAt);
    const scale = REPLAY_MS / Math.max(...recorded);
    this.offsets = recorded.map((offset) => Math.round(offset * scale));
  }

  async start({ target }: Video): Promise<StartResult> {
    const { run } = this.recording;
    if (!isSameVideo(target, run.target)) {
      return { ok: false, code: "demo_only", activeId: null, error: `Only ${videoName(run)} is in the demo` };
    }
    return { ok: true, id: this.idOf(this.now()) };
  }

  /** A replay never stops early, so there is nothing to resume. */
  async resume(): Promise<StartResult> {
    return { ok: false, code: "cannot_resume", activeId: null, error: "This run cannot be resumed" };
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

  async events(id: string, from = 0): Promise<RunEvent[]> {
    const startedAt = this.startOf(id);
    if (startedAt === null) return [];
    return this.eventsFrom(startedAt).slice(from, this.countPast(startedAt));
  }

  /** The demo offers no file. */
  async finishedFile(): Promise<null> {
    return null;
  }

  private idOf(startedAt: number): string {
    return `demo-${startedAt.toString(36)}`;
  }

  private startOf(id: string): number | null {
    const encoded = RUN_ID.exec(id)?.[1];
    const startedAt = encoded === undefined ? NaN : parseInt(encoded, 36);
    return startedAt <= this.now() ? startedAt : null;
  }

  private countPast(startedAt: number): number {
    const elapsed = this.now() - startedAt;
    return this.offsets.filter((offset) => offset <= elapsed).length;
  }

  private eventsFrom(startedAt: number): RunEvent[] {
    return this.recording.events.map((event, index) => ({
      ...event,
      at: new Date(startedAt + (this.offsets[index] ?? 0)).toISOString(),
    }));
  }
}
