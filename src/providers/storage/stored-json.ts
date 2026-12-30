export const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

/** Ids arrive from addresses, so they are checked before they become part of a path or a key. */
export function safe(name: string): string {
  if (!SAFE_NAME.test(name)) throw new Error(`${JSON.stringify(name)} is not a valid name`);
  return name;
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
