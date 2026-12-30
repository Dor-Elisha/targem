import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Kv } from "@/providers/storage/kv";

export const GUEST_COOKIE = "targem_guest";
export const OWNER_COOKIE = "targem_owner";

const DAY_SECONDS = 24 * 60 * 60;
const GUEST_SECONDS = 180 * DAY_SECONDS;
const OWNER_SECONDS = 30 * DAY_SECONDS;
const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_SECONDS = 15 * 60;

const digest = (text: string) => createHash("sha256").update(text).digest();
/** Takes the same time wherever the texts differ. */
const isSame = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

// The password is the key, so changing it ends every session.
const sign = (expires: string, password: string) =>
  createHmac("sha256", password).update(`owner:${expires}`).digest("base64url");

export function createOwnerSession(password: string, now = Date.now()): string {
  const expires = String(now + OWNER_SECONDS * 1000);
  return `${expires}.${sign(expires, password)}`;
}

export function isOwnerSession(session: string | undefined, password: string, now = Date.now()): boolean {
  const [expires = "", signature = ""] = session?.split(".") ?? [];
  return isSame(signature, sign(expires, password)) && Number(expires) > now;
}

export const isPassword = (attempt: string, password: string): boolean => isSame(attempt, password);

/** Counts an attempt to log in. False when this address has tried too often. */
export async function mayTryLogin(kv: Kv, address: string): Promise<boolean> {
  return (await kv.increment(`login:${address}`, LOGIN_WINDOW_SECONDS)) <= LOGIN_ATTEMPTS;
}

const options = (maxAge: number, origin: string) =>
  ({ httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge }) as const;

export const guestCookie = (token: string, origin: string) =>
  ({ name: GUEST_COOKIE, value: token, ...options(GUEST_SECONDS, origin) }) as const;
export const ownerCookie = (session: string, origin: string) =>
  ({ name: OWNER_COOKIE, value: session, ...options(OWNER_SECONDS, origin) }) as const;
