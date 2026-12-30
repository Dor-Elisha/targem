import { Redis } from "@upstash/redis";
import type { Kv } from "./kv";

const RELEASE = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;
const HOLD = `
for _, key in ipairs(KEYS) do
  local holder = redis.call("get", key)
  if holder and holder ~= ARGV[1] then return 0 end
end
for _, key in ipairs(KEYS) do redis.call("set", key, ARGV[1], "EX", ARGV[2]) end
return 1`;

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

  async set(key: string, value: string): Promise<void> {
    await this.redis.set(key, value);
  }

  async hold(keys: string[], value: string, ttlSeconds: number): Promise<boolean> {
    return Number(await this.redis.eval(HOLD, keys, [value, String(ttlSeconds)])) === 1;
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
