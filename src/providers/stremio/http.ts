export const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 45_000;

function assertAllowed(address: string): URL {
  const url = URL.canParse(address) ? new URL(address) : null;
  const host = url?.hostname ?? "";
  if (url?.protocol !== "https:" || !(host === "kitsu.io" || host.endsWith(".strem.io"))) {
    throw new Error(`${host || "This"} is not an allowed address`);
  }
  return url;
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    size += part.value.byteLength;
    if (size > MAX_BYTES) {
      await reader?.cancel();
      throw new Error("The file is too large");
    }
    chunks.push(part.value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Downloads text from the known subtitle sources, and from nowhere else. */
export async function fetchText(address: string, fetchFn: typeof fetch = fetch): Promise<string> {
  let url = assertAllowed(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchFn(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      url = assertAllowed(new URL(location, url).href);
      continue;
    }
    if (!response.ok) throw new Error(`${url.hostname} answered ${response.status}`);
    return readLimited(response);
  }
  throw new Error(`${url.hostname} redirected too many times`);
}
