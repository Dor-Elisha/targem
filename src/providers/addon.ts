import { z } from "zod";
import { RunStopped } from "@/engine/errors";
import type { Addon, AddonEntry } from "@/engine/ports";
import type { EpisodeRef } from "@/engine/types";

const TIMEOUT_MS = 45_000;

const listing = z.object({
  items: z.array(
    z.object({ imdb: z.string(), season: z.number(), episode: z.number(), title: z.string().default("") }),
  ),
});

const failure = (message: string) => new RunStopped("provider_error", message);

function fileName({ title, season, episode }: AddonEntry): string {
  const words = title.replace(/[^A-Za-z0-9]+/g, ".").replace(/^\.|\.$/g, "") || "episode";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${words}.S${pad(season)}E${pad(episode)}.he.srt`;
}

/** The private Stremio addon. Its address contains a key, so it never appears in an error. */
export class StremioAddon implements Addon {
  private readonly url: string;

  constructor(
    private readonly options: { url: string; password: string },
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.url = options.url.replace(/\/+$/, "");
  }

  async list(): Promise<AddonEntry[]> {
    const response = await this.post("list", {});
    const parsed = listing.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw failure("The addon gave an unexpected answer.");
    return parsed.data.items;
  }

  async upload(entry: AddonEntry & { srt: string; kitsuId: string | null }): Promise<void> {
    const { imdb, season, episode, title, srt, kitsuId } = entry;
    await this.post("upload", { imdb, season, episode, title, name: fileName(entry), kitsu: kitsuId, text: srt });
  }

  async read({ imdb, season, episode }: EpisodeRef): Promise<string | null> {
    // The number stands for a version, so a fresh one skips any cached copy.
    const response = await this.request(`/file/${Date.now()}/${imdb}/${season}/${episode}.srt`);
    if (response.status === 404) return null;
    this.assertOk(response);
    return response.text();
  }

  private async post(action: "list" | "upload", body: Record<string, unknown>): Promise<Response> {
    const response = await this.request(`/api/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: this.options.password, ...body }),
    });
    this.assertOk(response);
    return response;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    try {
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      return await this.fetchFn(this.url + path, { ...init, redirect: "error", signal });
    } catch {
      throw failure("Could not reach the addon.");
    }
  }

  private assertOk(response: Response): void {
    if (response.ok) return;
    if (response.status === 401) throw failure("The addon rejected the password.");
    if (response.status === 404) throw failure("The addon was not found. Check its address.");
    throw failure(`The addon answered with an error (${response.status}).`);
  }
}
