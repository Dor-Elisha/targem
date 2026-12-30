/** The few database operations the hosted app needs. Each one is atomic. */
export interface Kv {
  get(key: string): Promise<string | null>;
  getMany(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Takes keys for a while, or keeps those already held with this value. False, and no change, when another value holds one. */
  hold(keys: string[], value: string, ttlSeconds: number): Promise<boolean>;
  /** Deletes the key only while it still holds this value. */
  release(key: string, value: string): Promise<void>;
  /** Counts up from 1. The time to live starts with the first count. */
  increment(key: string, ttlSeconds: number): Promise<number>;
  append(key: string, value: string): Promise<void>;
  range(key: string, from: number): Promise<string[]>;
  addToSet(key: string, value: string): Promise<void>;
  removeFromSet(key: string, value: string): Promise<void>;
  members(key: string): Promise<string[]>;
}

type Stored = { value: string; expiresAt: number };

/** Keeps everything in this process, for local use and tests. */
export class MemoryKv implements Kv {
  private readonly values = new Map<string, Stored>();
  private readonly lists = new Map<string, string[]>();
  private readonly sets = new Map<string, Set<string>>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(key: string): Promise<string | null> {
    return this.read(key)?.value ?? null;
  }

  async getMany(keys: string[]): Promise<(string | null)[]> {
    return keys.map((key) => this.read(key)?.value ?? null);
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, { value, expiresAt: Infinity });
  }

  async hold(keys: string[], value: string, ttlSeconds: number): Promise<boolean> {
    if (keys.some((key) => (this.read(key)?.value ?? value) !== value)) return false;
    for (const key of keys) this.values.set(key, { value, expiresAt: this.expiry(ttlSeconds) });
    return true;
  }

  async delete(key: string): Promise<void> {
    this.values.delete(key);
    this.sets.delete(key);
  }

  async release(key: string, value: string): Promise<void> {
    if (this.read(key)?.value === value) this.values.delete(key);
  }

  async increment(key: string, ttlSeconds: number): Promise<number> {
    const known = this.read(key);
    const count = Number(known?.value ?? 0) + 1;
    this.values.set(key, { value: String(count), expiresAt: known?.expiresAt ?? this.expiry(ttlSeconds) });
    return count;
  }

  async append(key: string, value: string): Promise<void> {
    this.lists.set(key, [...(this.lists.get(key) ?? []), value]);
  }

  async range(key: string, from: number): Promise<string[]> {
    return (this.lists.get(key) ?? []).slice(from);
  }

  async addToSet(key: string, value: string): Promise<void> {
    this.sets.set(key, new Set([...(this.sets.get(key) ?? []), value]));
  }

  async removeFromSet(key: string, value: string): Promise<void> {
    this.sets.get(key)?.delete(value);
  }

  async members(key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? [])];
  }

  private expiry(ttlSeconds: number): number {
    return this.now() + ttlSeconds * 1000;
  }

  private read(key: string): Stored | undefined {
    const stored = this.values.get(key);
    return stored && stored.expiresAt > this.now() ? stored : undefined;
  }
}
