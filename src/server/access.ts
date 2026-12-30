import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Kv } from "@/providers/storage/kv";
import { parseJson } from "@/providers/storage/stored-json";

const guestSchema = z.object({
  id: z.string(),
  name: z.string(),
  episodes: z.number(),
  createdAt: z.string(),
  tokenHash: z.string(),
});
type StoredGuest = z.infer<typeof guestSchema>;

/** Someone the owner invited to translate a number of episodes. */
export type Guest = Omit<StoredGuest, "tokenHash"> & { used: number };

const ALL_GUESTS = "guests";
const guestKey = (id: string) => `guest:${id}`;
const tokenKey = (hash: string) => `token:${hash}`;
const usedKey = (id: string) => `used:${id}`;
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Invitations. The token in a link is the only proof of access, so just its hash is stored. */
export class Access {
  constructor(private readonly kv: Kv) {}

  async invite(name: string, episodes: number): Promise<{ guest: Guest; token: string }> {
    const token = randomBytes(32).toString("base64url");
    const stored: StoredGuest = {
      id: randomBytes(8).toString("hex"),
      name,
      episodes,
      createdAt: new Date().toISOString(),
      tokenHash: hashOf(token),
    };
    await this.kv.set(guestKey(stored.id), JSON.stringify(stored));
    await this.kv.addToSet(ALL_GUESTS, stored.id);
    await this.kv.set(tokenKey(stored.tokenHash), stored.id);
    return { guest: await this.withUsage(stored), token };
  }

  /** Null when the token is unknown or was revoked. */
  async find(token: string): Promise<Guest | null> {
    const id = token && (await this.kv.get(tokenKey(hashOf(token))));
    const stored = id ? await this.read(id) : null;
    return stored && this.withUsage(stored);
  }

  /** Newest first. */
  async list(): Promise<Guest[]> {
    const stored = await Promise.all((await this.kv.members(ALL_GUESTS)).map((id) => this.read(id)));
    const guests = await Promise.all(stored.filter((guest) => guest !== null).map((guest) => this.withUsage(guest)));
    return guests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async revoke(id: string): Promise<void> {
    const stored = await this.read(id);
    if (!stored) return;
    await this.kv.delete(tokenKey(stored.tokenHash));
    await this.kv.delete(guestKey(id));
    await this.kv.removeFromSet(ALL_GUESTS, id);
  }

  /** Whether this run was already counted, or there is room for one more. */
  async canUse({ id, episodes }: Pick<Guest, "id" | "episodes">, runId: string): Promise<boolean> {
    const used = await this.kv.members(usedKey(id));
    return used.includes(runId) || used.length < episodes;
  }

  /** Counts an episode. Repeating it for the same run changes nothing. */
  async charge(guestId: string, runId: string): Promise<void> {
    await this.kv.addToSet(usedKey(guestId), runId);
  }

  private async read(id: string): Promise<StoredGuest | null> {
    const text = await this.kv.get(guestKey(id));
    const parsed = guestSchema.safeParse(text === null ? null : parseJson(text));
    return parsed.success ? parsed.data : null;
  }

  private async withUsage({ id, name, episodes, createdAt }: StoredGuest): Promise<Guest> {
    return { id, name, episodes, createdAt, used: (await this.kv.members(usedKey(id))).length };
  }
}
