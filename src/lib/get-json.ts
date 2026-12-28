/** Reads JSON from the app's own server. Throws when the answer is not a success. */
export async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`The app answered ${response.status}`);
  return (await response.json()) as T;
}
