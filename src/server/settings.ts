import { chooseModel, type ModelChoice } from "./model-choice";

/** `demo` replays a recording, `live` translates for real, `fake` runs the engine on invented data for tests. */
export type Mode = "demo" | "live" | "fake";
/** Set when the app is on a public address: visitors get the demo, and real work takes an invite or the password. */
export type AccessControl = { password: string; origin: string };
export type Settings = { mode: Mode; access: AccessControl | null };

type Env = Record<string, string | undefined>;

const MIN_PASSWORD_LENGTH = 12;
const DEMO: Settings = { mode: "demo", access: null };

const read = (env: Env, name: string) => env[name]?.trim() ?? "";

function isOrigin(text: string): boolean {
  return URL.canParse(text) && new URL(text).origin === text;
}

/**
 * On a person's own computer the app is theirs, and they pay with their own key. On a public address the owner pays,
 * so anything unclear about who may translate ends in the demo, never in an open app.
 */
export function readSettings(env: Env = process.env): Settings {
  if (env.TARGEM_DEMO === "1") return DEMO;
  const mode = env.TARGEM_FAKE === "1" ? "fake" : "live";
  const password = read(env, "ADMIN_PASSWORD");
  const origin = read(env, "TARGEM_ORIGIN");
  const isPublic = Boolean(env.VERCEL || password || origin);
  if (!isPublic) return { mode, access: null };

  const hasKey = mode === "fake" || read(env, "ANTHROPIC_API_KEY") !== "";
  if (hasKey && password.length >= MIN_PASSWORD_LENGTH && isOrigin(origin)) return { mode, access: { password, origin } };
  console.error(
    `Showing only the demo: set ANTHROPIC_API_KEY, ADMIN_PASSWORD (${MIN_PASSWORD_LENGTH} characters or more) and TARGEM_ORIGIN (such as https://example.com).`,
  );
  return DEMO;
}

/** The model that translates. A public address uses only the default one of Anthropic, because its cap needs known prices. */
export function modelFor({ access }: Settings, env: Env = process.env): ModelChoice | null {
  return access ? chooseModel({ ...env, TARGEM_MODEL: undefined }, "anthropic") : chooseModel(env);
}

/** True on a computer where nobody has added a key yet. */
export const isKeyMissing = (settings: Settings, env: Env = process.env): boolean =>
  settings.mode === "live" && modelFor(settings, env) === null;
