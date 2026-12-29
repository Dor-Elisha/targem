import { Explained } from "./tools";

const NO_NETWORK = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH", "ETIMEDOUT"]);
const NO_WRITING = new Set(["EACCES", "EPERM", "EROFS"]);

/** One plain explanation, because an agent has to pass it on to a person. */
export function describeFailure(error: unknown): string {
  if (error instanceof Explained) return error.message;
  if (!(error instanceof Error)) return `Something went wrong: ${String(error)}`;
  const { code, path } = error as NodeJS.ErrnoException;
  const cause = error.cause as NodeJS.ErrnoException | undefined;
  if (error.message === "fetch failed" || NO_NETWORK.has(cause?.code ?? code ?? "")) {
    return "The internet could not be reached. If you work in a sandbox, ask the person to allow network access for this command, and run it again.";
  }
  if (NO_WRITING.has(code ?? "")) {
    return `It is not allowed to write to ${path ?? "a file"}. If you work in a sandbox, ask the person to allow it, and run the command again.`;
  }
  return `Something went wrong: ${error.message}`;
}
