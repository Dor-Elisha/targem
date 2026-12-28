/** `demo` replays a recording, `live` translates for real, `fake` runs the engine on invented data for tests. */
export type Mode = "demo" | "live" | "fake";
/** Set when the app is on a public address: visitors get the demo, and real work takes an invite or the password. */
export type AccessControl = { password: string; origin: string };
export type Settings = { mode: Mode; access: AccessControl | null };

type Env = Record<string, string | undefined>;

const MIN_PASSWORD_LENGTH = 12;
const DEMO: Settings = { mode: "demo", access: null };

/** Real translation costs money and uploads, so it takes an explicit setting. */
function readMode(env: Env): Mode {
  if (env.TARGEM_FAKE === "1") return "fake";
  return env.TARGEM_LIVE === "1" ? "live" : "demo";
}

function isOrigin(text: string): boolean {
  return URL.canParse(text) && new URL(text).origin === text;
}

/** Anything unclear about who may translate ends in the demo, never in an open app. */
export function readSettings(env: Env = process.env): Settings {
  const mode = readMode(env);
  if (mode === "demo") return DEMO;
  const password = env.ADMIN_PASSWORD?.trim() ?? "";
  const origin = env.TARGEM_ORIGIN?.trim() ?? "";
  if (!password && !env.VERCEL) return { mode, access: null };
  if (password.length >= MIN_PASSWORD_LENGTH && isOrigin(origin)) return { mode, access: { password, origin } };
  console.error(
    `Showing only the demo: set ADMIN_PASSWORD (${MIN_PASSWORD_LENGTH} characters or more) and TARGEM_ORIGIN (such as https://example.com).`,
  );
  return DEMO;
}
