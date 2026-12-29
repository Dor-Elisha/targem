import "server-only";

type Env = Record<string, string | undefined>;

/** Reads secrets. Its errors name settings, never their values. */
function readAll<Name extends string>(env: Env, names: readonly Name[]): Record<Name, string> {
  const values = names.map((name) => [name, env[name]?.trim() ?? ""] as const);
  const missing = values.filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`Missing settings: ${missing.join(", ")}. Add them to .env.local and restart.`);
  }
  return Object.fromEntries(values) as Record<Name, string>;
}

export const readApiKey = (env: Env = process.env): string => readAll(env, ["ANTHROPIC_API_KEY"]).ANTHROPIC_API_KEY;

/** The Stremio addon that a public app uploads to. */
export function readAddon(env: Env = process.env): { url: string; password: string } {
  const values = readAll(env, ["ADDON_URL", "ADDON_PASSWORD"]);
  if (!values.ADDON_URL.startsWith("https://")) throw new Error("ADDON_URL must be an https address.");
  return { url: values.ADDON_URL, password: values.ADDON_PASSWORD };
}

/** The names are the ones that Upstash's integration sets on Vercel. */
export function readDatabase(env: Env = process.env): { url: string; token: string } {
  const values = readAll(env, ["KV_REST_API_URL", "KV_REST_API_TOKEN"]);
  return { url: values.KV_REST_API_URL, token: values.KV_REST_API_TOKEN };
}

/** Two forms of one address: `install` opens Stremio, `manifest` can be pasted into it. */
export type AddonLink = { install: string; manifest: string };

/** The watch-only address for guests. The owner's own address is refused, because it also opens the upload page. */
export function readAddonLink(env: Env = process.env): AddonLink | null {
  const clean = (name: string) => (env[name]?.trim() ?? "").replace(/(\/manifest\.json)?\/*$/, "");
  const url = clean("ADDON_GUEST_URL");
  if (!url.startsWith("https://") || url === clean("ADDON_URL")) return null;
  const manifest = `${url}/manifest.json`;
  return { manifest, install: manifest.replace("https:", "stremio:") };
}
