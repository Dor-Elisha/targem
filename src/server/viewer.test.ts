import { expect, it } from "vitest";
import { MemoryKv } from "@/providers/storage/kv";
import { Access } from "./access";
import { createOwnerSession, isOwnerSession, isPassword, mayTryLogin, ownerCookie } from "./session";
import type { Settings } from "./settings";
import { identify } from "./viewer";

const password = "long enough password";
const hosted: Settings = { mode: "live", access: { password, origin: "https://targem.example" } };
const noGuests = () => {
  throw new Error("the database is not needed here");
};
const visitor = { kind: "visitor", hadInvite: false };

it("treats everyone as a visitor in the demo", async () => {
  const session = createOwnerSession(password);
  const settings: Settings = { mode: "demo", access: null };
  await expect(identify({ host: "localhost:3200", ownerSession: session, guestToken: "x" }, settings, noGuests)).resolves.toEqual(visitor);
});

it("treats only this computer as the owner of a private app", async () => {
  const settings: Settings = { mode: "live", access: null };
  await expect(identify({ host: "127.0.0.1:3200" }, settings, noGuests)).resolves.toEqual({ kind: "owner" });
  await expect(identify({ host: "evil.com" }, settings, noGuests)).resolves.toEqual(visitor);
  await expect(identify({ host: null }, settings, noGuests)).resolves.toEqual(visitor);
});

it("recognises guests, the owner and nobody else when hosted", async () => {
  const access = new Access(new MemoryKv());
  const { guest, token } = await access.invite("Noa", 3);
  const who = (credentials: object) => identify({ host: "localhost:3200", ...credentials }, hosted, () => access);

  await expect(identify({ host: "localhost:3200" }, hosted, noGuests)).resolves.toEqual(visitor);
  await expect(who({ guestToken: token })).resolves.toEqual({ kind: "guest", guest });
  await expect(who({ guestToken: token, ownerSession: createOwnerSession(password) })).resolves.toEqual({ kind: "owner" });
  await expect(who({ ownerSession: createOwnerSession("another password") })).resolves.toEqual(visitor);
  await access.revoke(guest.id);
  await expect(who({ guestToken: token })).resolves.toEqual({ kind: "visitor", hadInvite: true });
});

it("ends an owner session after 30 days, or when anything in it changes", () => {
  const day = 24 * 60 * 60 * 1000;
  const session = createOwnerSession(password, 0);
  const [expires, signature] = session.split(".");
  expect(isOwnerSession(session, password, 29 * day)).toBe(true);
  expect(isOwnerSession(session, password, 30 * day)).toBe(false);
  for (const changed of [undefined, "", ".", `${Number(expires) + day}.${signature}`, `${expires}.`, `${expires}`]) {
    expect(isOwnerSession(changed, password, 0)).toBe(false);
  }
});

it("compares passwords exactly", () => {
  expect(isPassword(password, password)).toBe(true);
  expect(isPassword(`${password} `, password)).toBe(false);
  expect(isPassword("", password)).toBe(false);
});

it("stops an address that tries too many passwords, without stopping others", async () => {
  const kv = new MemoryKv();
  for (let i = 0; i < 10; i++) expect(await mayTryLogin(kv, "1.1.1.1")).toBe(true);
  expect(await mayTryLogin(kv, "1.1.1.1")).toBe(false);
  expect(await mayTryLogin(kv, "2.2.2.2")).toBe(true);
});

it("keeps cookies away from scripts, and on https away from plain requests", () => {
  expect(ownerCookie("s", "https://targem.example")).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
  expect(ownerCookie("s", "http://127.0.0.1:3203")).toMatchObject({ httpOnly: true, secure: false });
});
