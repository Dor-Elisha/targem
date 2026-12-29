/** A setting is missing or wrong. The message names settings, never their values, so it may be shown. */
export class SettingsError extends Error {
  override name = "SettingsError";
}

/** Goes by the name, because pages and routes are bundled apart and each has a class of its own. */
export const isSettingsError = (error: unknown): error is Error => error instanceof Error && error.name === "SettingsError";
