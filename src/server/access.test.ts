import { expect, it } from "vitest";
import { MemoryKv } from "@/providers/kv";
import { Access } from "./access";

it("invites a guest by a long random token and stores only its hash", async () => {
  const kv = new MemoryKv();
  const written: string[] = [];
  const set = kv.set.bind(kv);
  kv.set = (key, value, options) => {
    written.push(key, value);
    return set(key, value, options);
  };
  const access = new Access(kv);
  const { guest, token } = await access.invite("Noa", 3);
  expect(Buffer.from(token, "base64url")).toHaveLength(32);
  expect(guest).toMatchObject({ name: "Noa", episodes: 3, used: 0 });
  await expect(access.find(token)).resolves.toEqual(guest);
  expect(written.join()).toContain("Noa");
  expect(written.join()).not.toContain(token);
});

it("finds nobody for an unknown, empty or revoked token", async () => {
  const access = new Access(new MemoryKv());
  const { guest, token } = await access.invite("Noa", 3);
  await access.invite("Amit", 1);
  await access.revoke(guest.id);
  await access.revoke("unknown");
  for (const wrong of [token, "", "x".repeat(43)]) await expect(access.find(wrong)).resolves.toBeNull();
  expect((await access.list()).map(({ name }) => name)).toEqual(["Amit"]);
});

it("counts every run once", async () => {
  const access = new Access(new MemoryKv());
  const { guest, token } = await access.invite("Noa", 2);
  await expect(access.canUse(guest, "run-1")).resolves.toBe(true);
  await access.charge(guest.id, "run-1");
  await access.charge(guest.id, "run-1");
  await expect(access.find(token)).resolves.toMatchObject({ used: 1 });
  await access.charge(guest.id, "run-2");
  // A counted run may continue, a new one may not begin.
  await expect(access.canUse(guest, "run-1")).resolves.toBe(true);
  await expect(access.canUse(guest, "run-3")).resolves.toBe(false);
  await expect(access.list()).resolves.toMatchObject([{ used: 2 }]);
});
