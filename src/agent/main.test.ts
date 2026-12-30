import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { commandFor } from "@/server/command-line";

const folder = mkdtempSync(path.join(tmpdir(), "targem-main-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** As an agent runs it: through a shell, from another folder. */
function run(command: string) {
  const line = `${commandFor(process.cwd(), process.platform)} ${command}`;
  const env = { ...process.env, HOME: folder, TMPDIR: folder, TARGEM_FAKE: "1" };
  const { status, stdout, stderr } = spawnSync(line, { shell: true, cwd: folder, env, encoding: "utf8" });
  return { status, stdout, stderr };
}

it("answers from any folder", () => {
  expect(run("search quiet")).toEqual({
    status: 0,
    stdout: expect.stringContaining("\ntt0000001 · Quiet Harbor (2024) · Series\ntt0000002 · The Quiet Hours (2019) · Series\n"),
    stderr: "",
  });
}, 20_000);

it("starts without the program tsx, which opens a socket that sandboxes of agents refuse", async () => {
  const { scripts } = JSON.parse(await readFile("package.json", "utf8")) as { scripts: Record<string, string> };
  expect(scripts.agent).toMatch(/^node /);
});

it("explains a mistake without a stack", () => {
  const { status, stdout, stderr } = run("save");
  expect({ status, stderr }).toEqual({ status: 1, stderr: "" });
  expect(stdout).toMatch(/^Nothing was asked for yet[^\n]+\n$/);
}, 20_000);
