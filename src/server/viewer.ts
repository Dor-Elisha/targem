import type { Access } from "./access";
import { isLocalHost } from "./guard";
import type { Person } from "./run-manager";
import { isOwnerSession } from "./session";
import type { Settings } from "./settings";

/** `hadInvite`: came with an invite that was revoked. */
export type Viewer = { kind: "visitor"; hadInvite: boolean } | Person;

type Credentials = { host: string | null; ownerSession?: string; guestToken?: string };

/** Who sent a request. Everyone is a visitor until something proves otherwise. */
export async function identify(
  { host, ownerSession, guestToken }: Credentials,
  { mode, access: control }: Settings,
  guests: () => Access,
): Promise<Viewer> {
  const visitor: Viewer = { kind: "visitor", hadInvite: false };
  if (mode === "demo") return visitor;
  if (!control) return isLocalHost(host) ? { kind: "owner" } : visitor;
  if (isOwnerSession(ownerSession, control.password)) return { kind: "owner" };
  if (!guestToken) return visitor;
  const guest = await guests().find(guestToken);
  return guest ? { kind: "guest", guest } : { kind: "visitor", hadInvite: true };
}

export const isRevoked = (viewer: Viewer): boolean => viewer.kind === "visitor" && viewer.hadInvite;
