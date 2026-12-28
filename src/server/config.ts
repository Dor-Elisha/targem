import "server-only";

export type Config = { apiKey: string; addon: { url: string; password: string } };

/** Reads the secrets. Its errors name settings, never their values. */
export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const read = (name: string) => env[name]?.trim() ?? "";
  const missing = ["ANTHROPIC_API_KEY", "ADDON_URL", "ADDON_PASSWORD"].filter((name) => !read(name));
  if (missing.length > 0) {
    throw new Error(`Missing settings: ${missing.join(", ")}. Add them to .env.local and restart.`);
  }
  const url = read("ADDON_URL");
  if (!url.startsWith("https://")) throw new Error("ADDON_URL must be an https address.");
  return { apiKey: read("ANTHROPIC_API_KEY"), addon: { url, password: read("ADDON_PASSWORD") } };
}
