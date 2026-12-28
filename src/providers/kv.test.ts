import type { Redis } from "@upstash/redis";
import { expect, it } from "vitest";
import { MemoryKv } from "./kv";
import { RedisKv } from "./redis-kv";

it("gives a key to the first of two requests, until its time is over", async () => {
  let now = 0;
  const kv = new MemoryKv(() => now);
  const lock = (value: string) => kv.set("lock", value, { onlyIfNew: true, ttlSeconds: 10 });
  expect(await Promise.all([lock("a"), lock("b")])).toEqual([true, false]);
  now = 9_999;
  expect(await kv.get("lock")).toBe("a");
  now = 10_000;
  expect(await kv.get("lock")).toBeNull();
  expect(await lock("b")).toBe(true);
});

it("releases a key only for its holder", async () => {
  const kv = new MemoryKv();
  await kv.set("lock", "a");
  await kv.release("lock", "b");
  expect(await kv.get("lock")).toBe("a");
  await kv.release("lock", "a");
  expect(await kv.get("lock")).toBeNull();
});

it("counts within a fixed window", async () => {
  let now = 0;
  const kv = new MemoryKv(() => now);
  expect(await kv.increment("tries", 60)).toBe(1);
  now = 59_000;
  expect(await kv.increment("tries", 60)).toBe(2);
  now = 60_000;
  expect(await kv.increment("tries", 60)).toBe(1);
});

/** Records what would be sent, and answers from a list. */
function recordedRedis(...answers: unknown[]) {
  const sent: unknown[][] = [];
  const client: unknown = new Proxy({}, {
    get: (_, command: string) => (...args: unknown[]) => {
      sent.push([command, ...args]);
      return command === "exec" || !sent.some(([name]) => name === "multi") ? Promise.resolve(answers.shift()) : client;
    },
  });
  return { kv: new RedisKv(client as Redis), sent };
}

it("asks Redis for locks, windows and releases in single steps", async () => {
  const lock = recordedRedis("OK", null);
  expect(await lock.kv.set("k", "a", { onlyIfNew: true, ttlSeconds: 5 })).toBe(true);
  expect(await lock.kv.set("k", "b", { onlyIfNew: true, ttlSeconds: 5 })).toBe(false);
  expect(lock.sent[0]).toEqual(["set", "k", "a", { nx: true, ex: 5 }]);

  const count = recordedRedis([null, 3]);
  expect(await count.kv.increment("tries", 60)).toBe(3);
  expect(count.sent).toEqual([["multi"], ["set", "tries", "0", { nx: true, ex: 60 }], ["incr", "tries"], ["exec"]]);

  const release = recordedRedis(1);
  await release.kv.release("k", "a");
  expect(release.sent[0]).toEqual(["eval", expect.stringContaining('redis.call("get", KEYS[1]) == ARGV[1]'), ["k"], ["a"]]);
});

it("asks for nothing when there are no keys", async () => {
  const { kv, sent } = recordedRedis();
  expect(await kv.getMany([])).toEqual([]);
  expect(sent).toEqual([]);
});
