export type PostResult = { ok: true; id: string } | { ok: false; error: string; activeId: string | null };

/** Starts or resumes a run. Every failure comes back as a message for the person using the page. */
export async function postRun(path: string, body: unknown): Promise<PostResult> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json()) as { id?: string; error?: string; activeId?: string | null };
    if (response.ok && answer.id) return { ok: true, id: answer.id };
    return { ok: false, error: answer.error ?? "The run could not start", activeId: answer.activeId ?? null };
  } catch {
    return { ok: false, error: "The app is not responding. Check that it is still running.", activeId: null };
  }
}
