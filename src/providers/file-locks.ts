import { randomBytes } from "node:crypto";
import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isMissing, replaceFile } from "./files";
import { MemoryKv } from "./kv";
import { parseJson } from "./stored-json";

const lockSchema = z.object({ value: z.string(), pid: z.number().int().positive(), expiresAt: z.number() });

const isLock = (key: string) => key.startsWith("lock:");

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // A process of another user exists, but may not be asked.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Shares locks between processes on one computer, such as the website and the terminal. Each lock is a file, and is free
 * once its process has ended, so work that was cut off can continue at once. Everything else stays in memory.
 */
export class FileLockKv extends MemoryKv {
  constructor(
    private readonly folder: string,
    private readonly clock: () => number = Date.now,
  ) {
    super(clock);
  }

  override async get(key: string): Promise<string | null> {
    return isLock(key) ? this.holderOf(key) : super.get(key);
  }

  override async getMany(keys: string[]): Promise<(string | null)[]> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  override async hold(keys: string[], value: string, ttlSeconds: number): Promise<boolean> {
    if (!keys.every(isLock)) return super.hold(keys, value, ttlSeconds);
    const text = JSON.stringify({ value, pid: process.pid, expiresAt: this.clock() + ttlSeconds * 1000 });
    const taken: string[] = [];
    for (const key of keys) {
      const holder = await this.holderOf(key);
      if (holder === value) {
        await replaceFile(this.file(key), text);
      } else if (holder === null && (await this.take(key, text))) {
        taken.push(key);
      } else {
        await Promise.all(taken.map((other) => this.release(other, value)));
        return false;
      }
    }
    return true;
  }

  override async release(key: string, value: string): Promise<void> {
    if (!isLock(key)) return super.release(key, value);
    if ((await this.holderOf(key)) === value) await rm(this.file(key), { force: true });
  }

  /** Of two processes that try together, only one succeeds: a link is made whole or not at all. */
  private async take(key: string, text: string): Promise<boolean> {
    const file = this.file(key);
    const temporary = `${file}.${randomBytes(4).toString("hex")}.tmp`;
    await mkdir(this.folder, { recursive: true });
    await writeFile(temporary, text);
    try {
      await link(temporary, file);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Who holds a lock now. One that is over is removed. */
  private async holderOf(key: string): Promise<string | null> {
    const file = this.file(key);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    const lock = lockSchema.safeParse(parseJson(text)).data;
    if (lock && lock.expiresAt > this.clock() && isAlive(lock.pid)) return lock.value;
    await rm(file, { force: true });
    return null;
  }

  private file(key: string): string {
    return path.join(this.folder, encodeURIComponent(key));
  }
}
