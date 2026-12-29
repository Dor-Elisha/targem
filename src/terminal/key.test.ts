import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chooseModel } from "@/server/model-choice";
import { detectCompany, problemWithKey, readEnv, saveKey } from "./key";

const KEY = "sk-ant-api03-invented-key-for-tests";

it.each([
  ["sk-ant-api03-abc", "anthropic"],
  ["AIzaSyAbc", "gemini"],
  ["sk-proj-abc", "openai"],
  ["sk-svcacct-abc", "openai"],
  ["sk-admin-abc", "openai"],
  ["sk-abc", null],
  ["something-else", null],
])("reads the company of %s", (key, company) => {
  expect(detectCompany(key)).toBe(company);
});

it("accepts a key with a line break around it", () => {
  expect(problemWithKey(`\n${KEY} `)).toBeUndefined();
});

it.each(["", "short", "my key is sk-ant-api03-abcdef", `"${KEY}"`, `ANTHROPIC_API_KEY=${KEY}`, `${KEY}#1`, `${KEY}מפתח`])(
  "refuses %j",
  (text) => {
    expect(problemWithKey(text)).toBe("This does not look like an API key.");
  },
);

describe("the settings file", () => {
  let folder: string;
  let file: string;

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "targem-key-"));
    file = path.join(folder, ".env.local");
  });
  afterEach(() => rm(folder, { recursive: true }));

  it("is created for this person only, and gives the key back", async () => {
    await saveKey(file, "anthropic", KEY);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(chooseModel(readEnv(file, {}))).toMatchObject({ provider: "anthropic", apiKey: KEY });
  });

  it("keeps everything else in it, and closes it to other people", async () => {
    const example = await readFile(".env.example", "utf8");
    await writeFile(file, example, { mode: 0o644 });
    await saveKey(file, "openai", KEY);
    expect(await readFile(file, "utf8")).toBe(example.replace("OPENAI_API_KEY=", `OPENAI_API_KEY=${KEY}`));
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it.each([
    ["A=1", `A=1\nGEMINI_API_KEY=${KEY}\n`],
    ["A=1\r\nGEMINI_API_KEY=old\r\nB=2\r\n", `A=1\r\nGEMINI_API_KEY=${KEY}\r\nB=2\r\n`],
    ["# GEMINI_API_KEY=\n", `# GEMINI_API_KEY=\nGEMINI_API_KEY=${KEY}\n`],
    ["export GEMINI_API_KEY = old\n", `GEMINI_API_KEY=${KEY}\n`],
    ["GEMINI_API_KEY=a\nGEMINI_API_KEY=b\n", `GEMINI_API_KEY=${KEY}\nGEMINI_API_KEY=${KEY}\n`],
  ])("changes only the line of the key in %j", async (before, after) => {
    await writeFile(file, before);
    await saveKey(file, "gemini", KEY);
    expect(await readFile(file, "utf8")).toBe(after);
  });

  it("gives way to the environment, but not to an empty setting there", async () => {
    await writeFile(file, "OPENAI_API_KEY=file\nTARGEM_MODEL=file\n");
    expect(readEnv(file, { OPENAI_API_KEY: "", TARGEM_MODEL: "shell" })).toMatchObject({ OPENAI_API_KEY: "file", TARGEM_MODEL: "shell" });
    expect(readEnv(path.join(folder, "missing"), { A: "1" })).toEqual({ A: "1" });
  });
});
