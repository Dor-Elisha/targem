/** `demo` replays a recording, `live` translates for real, `fake` runs the engine on invented data for tests. */
export type Mode = "demo" | "live" | "fake";

/** Real translation costs money and uploads, so it takes an explicit setting. */
export function readMode(env: Record<string, string | undefined> = process.env): Mode {
  if (env.TARGEM_FAKE === "1") return "fake";
  return env.TARGEM_LIVE === "1" ? "live" : "demo";
}
