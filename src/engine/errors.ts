import type { TokenUsage } from "./model";
import type { StopReason } from "./types";

/** Ends a run in an expected way. The message is written for the person using the app. */
export class RunStopped extends Error {
  constructor(
    readonly reason: StopReason,
    message: string,
  ) {
    super(message);
    this.name = "RunStopped";
  }
}

/** An answer that broke off. The API still bills for it, so it carries the most it can have used. */
export class ModelInterrupted extends RunStopped {
  constructor(
    message: string,
    readonly usage: TokenUsage,
    reason: StopReason = "provider_error",
  ) {
    super(reason, message);
    this.name = "ModelInterrupted";
  }
}
