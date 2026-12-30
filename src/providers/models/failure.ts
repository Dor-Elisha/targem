import { ModelInterrupted, RunStopped } from "@/engine/errors";
import type { TokenUsage } from "@/engine/model";

/** A company whose API can run the agents, as named in messages to the person using the app. */
export type Company = { name: string; keyName: string };
/** With the page where a person makes a key, and the model used by default. */
export type ProviderCompany = Company & { keyPage: string; model: string };

/**
 * What went wrong with a call, without anything the API wrote, because its messages may repeat the key.
 * - `timeout`: our own deadline passed.
 * - `account`: no credit or quota is left.
 */
export type FailureCause = "timeout" | "account" | "key" | "connection" | { status: number };

function explain({ name, keyName }: Company, cause: FailureCause): string {
  if (cause === "timeout") return "This step took too long. Resume to try again.";
  if (cause === "account") return `The ${name} account needs attention before more can be translated.`;
  if (cause === "key") return `The ${name} API key was rejected. Check ${keyName}.`;
  if (cause === "connection") return `Could not reach the ${name} API.`;
  const { status } = cause;
  if (status === 401) return explain({ name, keyName }, "key");
  if (status === 402) return explain({ name, keyName }, "account");
  if (status === 403) return `The ${name} API key may not use this model.`;
  if (status === 404) return `The ${name} API does not offer this model. Check TARGEM_MODEL.`;
  if (status === 429) return `The ${name} API is rate limited. Try again in a few minutes.`;
  if (status >= 500) return `The ${name} API is not available right now. Try again later.`;
  return `The ${name} API rejected the request (${status}).`;
}

/** Statuses that every later call would get too: a wrong key, no credit, or a model that is not offered. */
const LASTING = [401, 402, 403, 404];
const isLasting = (cause: FailureCause) =>
  typeof cause === "string" ? cause === "account" || cause === "key" : LASTING.includes(cause.status);

/** The error that ends a run after a failed call. Pass the usage when an answer had already begun, since it is paid for. */
export function failure(company: Company, cause: FailureCause, usage?: TokenUsage): RunStopped {
  const label = typeof cause === "string" ? cause : `status ${cause.status}`;
  console.error(`${company.name} request failed: ${label}`);
  const message = explain(company, cause);
  const reason = isLasting(cause) ? "account" : "provider_error";
  return usage ? new ModelInterrupted(message, usage, reason) : new RunStopped(reason, message);
}
