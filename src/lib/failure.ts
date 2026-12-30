/** Why the app refused or failed to do something. The message beside it is in English, so other languages go by the code. */
export type FailureCode =
  | "no_connection"
  | "download_failed"
  | "other_active"
  | "series_busy"
  | "no_episodes_left"
  | "daily_limit"
  | "over_limit"
  | "cannot_resume"
  | "movies_local_only"
  | "demo_only"
  | "invite_ended"
  | "link_ended"
  | "log_in_again"
  | "wrong_password"
  | "too_many_attempts"
  | "invalid"
  | "settings"
  | "unknown";

export type Failure = { error: string; code: FailureCode; activeId: string | null };
