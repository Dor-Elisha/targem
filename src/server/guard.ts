import type { Settings } from "./settings";

const LOCAL_HOST = /^(127\.0\.0\.1|localhost):\d+$/;

export const isLocalHost = (host: string | null): boolean => LOCAL_HOST.test(host ?? "");

/** Without access control everyone who reaches the app is its owner, so only this computer may. */
const isPrivate = ({ mode, access }: Settings) => mode !== "demo" && !access;

/** Stops other sites from reading a private app through a domain that points to this computer. */
export function isAllowedHost(request: Request, settings: Settings): boolean {
  return !isPrivate(settings) || isLocalHost(request.headers.get("host"));
}

function ownOrigin(request: Request, settings: Settings): string | null {
  if (settings.access) return settings.access.origin;
  const host = request.headers.get("host");
  if (isPrivate(settings)) return isLocalHost(host) ? `http://${host}` : null;
  // The demo has nothing to protect. It only has to work under any address.
  const origin = request.headers.get("origin") ?? "";
  return URL.canParse(origin) && new URL(origin).host === host ? origin : null;
}

/** True only for a JSON request sent by the app's own pages, since a run costs money and uploads. */
export function isOwnRequest(request: Request, settings: Settings): boolean {
  const { headers } = request;
  const origin = headers.get("origin");
  return (
    origin !== null &&
    origin === ownOrigin(request, settings) &&
    headers.get("content-type")?.split(";")[0]?.trim() === "application/json"
  );
}
