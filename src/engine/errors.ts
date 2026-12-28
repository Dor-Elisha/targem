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
