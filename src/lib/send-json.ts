import type { Failure } from "./failure";

export type SendResult<T> = { ok: true; value: T } | ({ ok: false } & Failure);

/** Asks the app's own server to change something. Every failure comes back as a message for the person using the page. */
export async function sendJson<T>(method: "POST" | "DELETE", path: string, body: unknown): Promise<SendResult<T>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer: unknown = await response.json();
    if (response.ok) return { ok: true, value: answer as T };
    const { error, code, activeId } = answer as Partial<Failure>;
    return { ok: false, error: error ?? "The request failed", code: code ?? "unknown", activeId: activeId ?? null };
  } catch {
    return { ok: false, error: "The app is not responding. Try again in a moment", code: "no_connection", activeId: null };
  }
}
