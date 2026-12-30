import type { z } from "zod";
import type { FailureCode } from "@/lib/failure";
import { isOwnRequest } from "./guard";
import type { StartResult } from "./run-manager";
import type { Settings } from "./settings";
import { isSettingsError } from "./settings-error";

export const problem = (status: number, code: FailureCode, error: string, extra: object = {}) =>
  Response.json({ code, error, ...extra }, { status });

type Refusal = { code: FailureCode; error: string };
type Handling<T> = { schema: z.ZodType<T>; invalid: Refusal; work: (value: T) => Promise<Response> };

/** Checks a request that changes something before doing its work. */
export async function handleChange<T>(request: Request, settings: Settings, { schema, invalid, work }: Handling<T>): Promise<Response> {
  if (!isOwnRequest(request, settings)) return problem(403, "unknown", "This request did not come from the app");
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, invalid.code, invalid.error);
  try {
    return await work(parsed.data);
  } catch (error) {
    // The only expected failure here is a missing setting, whose message has no values in it.
    console.error("The request failed:", error);
    if (isSettingsError(error)) return problem(500, "settings", error.message);
    return problem(500, "unknown", "Something went wrong. The details are in the server log");
  }
}

export function runResponse(result: StartResult, successStatus: number): Response {
  if (result.ok) return Response.json({ id: result.id }, { status: successStatus });
  return problem(409, result.code, result.error, { activeId: result.activeId });
}
