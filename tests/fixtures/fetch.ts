export type Request = { url: string; init: RequestInit | undefined };
type Reply = Response | ((request: Request) => Response);

/** A fetch that answers from a table of address prefixes and records what was asked. */
export function stubFetch(replies: Record<string, Reply>) {
  const requests: Request[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const request = { url: String(input), init };
    requests.push(request);
    const match = Object.entries(replies).find(([prefix]) => request.url.startsWith(prefix));
    if (!match) throw new TypeError(`fetch failed: ${request.url}`);
    return typeof match[1] === "function" ? match[1](request) : match[1].clone();
  };
  return { fetchFn, requests };
}

export const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
