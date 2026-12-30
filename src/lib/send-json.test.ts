import { afterEach, expect, test, vi } from "vitest";
import { sendJson } from "./send-json";

afterEach(() => vi.unstubAllGlobals());

const answerWith = (body: unknown, status: number) => vi.stubGlobal("fetch", async () => Response.json(body, { status }));

test("keeps the code and the active run of a refusal", async () => {
  answerWith({ code: "other_active", error: "Another episode is being translated", activeId: "one" }, 409);
  await expect(sendJson("POST", "/api/runs", {})).resolves.toEqual({
    ok: false,
    code: "other_active",
    error: "Another episode is being translated",
    activeId: "one",
  });
});

test("gives every failure a code, also when the answer has none or never comes", async () => {
  answerWith({}, 500);
  await expect(sendJson("POST", "/api/runs", {})).resolves.toMatchObject({ ok: false, code: "unknown" });
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
  await expect(sendJson("POST", "/api/runs", {})).resolves.toMatchObject({ ok: false, code: "no_connection" });
});
