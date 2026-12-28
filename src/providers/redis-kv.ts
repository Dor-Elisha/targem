import { Redis } from "@upstash/redis";
import type { Kv } from "./kv";

const RELEASE = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

/** The database of the hosted app, reached over HTTPS. */
export class RedisKv implements Kv {
  constructor(private readonly redis: Redis) {}

  static connect({ url, token }: { url: string; token: string }): RedisKv {
    // Values are read back exactly as they were written.
    return new RedisKv(new Redis({ url, token, automaticDeserialization: false }));
  }

  get(key: string): Promise<string | null> {
    return this.redis.get<string>(key);
  }

  async getMany(keys: string[]): Promise<(string | null)[]> {
    return keys.length === 0 ? [] : this.redis.mget<(string | null)[]>(keys);
  }

  async set(key: string, value: string, options: { ttlSeconds?: number; onlyIfNew?: boolean } = {}): Promise<boolean> {
    const { ttlSeconds: ex, onlyIfNew } = options;
    const answer = onlyIfNew
      ? await this.redis.set(key, value, ex === undefined ? { nx: true } : { nx: true, ex })
      : await this.redis.set(key, value, ex === undefined ? undefined : { ex });
    return answer !== null;
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async release(key: string, value: string): Promise<void> {
    await this.redis.eval(RELEASE, [key], [value]);
  }

  async increment(key: string, ttlSeconds: number): Promise<number> {
    const [, count] = await this.redis.multi().set(key, "0", { nx: true, ex: ttlSeconds }).incr(key).exec();
    return Number(count);
  }

  async append(key: string, value: string): Promise<void> {
    await this.redis.rpush(key, value);
  }

  range(key: string, from: number): Promise<string[]> {
    return this.redis.lrange<string>(key, from, -1);
  }

  async addToSet(key: string, value: string): Promise<void> {
    await this.redis.sadd(key, value);
  }

  async removeFromSet(key: string, value: string): Promise<void> {
    await this.redis.srem(key, value);
  }

  members(key: string): Promise<string[]> {
    return this.redis.smembers<string[]>(key);
  }
}
