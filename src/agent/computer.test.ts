import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { describeFailure } from "./failure";
import { installCommands } from "./install";
import { openCommands } from "./open";
import { commandFor, type System } from "./system";
import type { Tools } from "./tools";

let folder: string;
let project: string;
let home: string;
let shown: string[][];
let background: string[][];
let stopped: number[];
/** What answers at the address of the website. */
let page: string | null;
let running: Map<number, string>;
let hasKey: boolean;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "targem-computer-"));
  project = path.join(folder, "it's a folder");
  home = path.join(folder, "home");
  await mkdir(path.join(project, "data"), { recursive: true });
  [shown, background, stopped, page, running, hasKey] = [[], [], [], null, new Map(), true];
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const TARGEM = "<html><head><title>Targem</title>";

function commands(options: Partial<System> = {}) {
  const system: System = {
    platform: "darwin",
    home,
    node: "/opt/node/bin/node",
    show: async (command, args) => {
      shown.push([command, ...args]);
      return true;
    },
    has: async () => true,
    startInBackground: async (command, args) => {
      background.push([command, ...args]);
      page = TARGEM;
      running.set(77, "node next dev");
      return 77;
    },
    commandOf: async (pid) => running.get(pid) ?? null,
    stop: async (pid) => void stopped.push(pid),
    getPage: async () => page,
    wait: async () => undefined,
    ...options,
  };
  const root = path.join(project, "data");
  const all = { ...openCommands({ system, project, root, isFake: false, hasKey: () => hasKey }), ...installCommands({ system, project }) };
  return (name: string, ...args: string[]) => {
    const command = all[name];
    if (!command) throw new Error(`No command ${name}`);
    return command.run(args, {} as Tools);
  };
}

describe("the terminal", () => {
  it("opens a window on a Mac in which Targem already runs", async () => {
    expect(await commands()("open", "terminal")).toMatch(/window/);
    const script = path.join(project, "data", "targem.command");
    expect(shown).toEqual([["open", script]]);
    expect(await readFile(script, "utf8")).toContain(`cd '${project.replace("'", `'\\''`)}'`);
    expect((await stat(script)).mode & 0o100).toBe(0o100);
  });

  it("opens one on Windows and Linux", async () => {
    await commands({ platform: "win32" })("open", "terminal");
    expect(shown).toEqual([["explorer.exe", path.join(project, "data", "targem.cmd")]]);
    expect(await readFile(path.join(project, "data", "targem.cmd"), "utf8")).toContain("npm run terminal");
    shown = [];
    await commands({ platform: "linux", has: async (name) => name === "konsole" })("open", "terminal");
    expect(shown).toEqual([["konsole", "-e", path.join(project, "data", "targem.sh")]]);
  });

  it("gives one ready line when no window can be opened", async () => {
    const line = `cd '${project.replace("'", `'\\''`)}' && npm run terminal`;
    expect(await commands({ show: async () => false })("open", "terminal")).toContain(line);
    expect(await commands({ platform: "linux", has: async () => false })("open", "terminal")).toContain(line);
  });
});

describe("the website", () => {
  it("starts it once, and opens the browser", async () => {
    const run = commands();
    expect(await run("open", "website")).toContain("http://127.0.0.1:3200");
    await run("open", "website");
    expect(background).toHaveLength(1);
    expect(shown).toEqual([["open", "http://127.0.0.1:3200"], ["open", "http://127.0.0.1:3200"]]);
  });

  it("says when the address belongs to another program, or when nothing answers", async () => {
    page = "<title>Something else</title>";
    await expect(commands()("open", "website")).rejects.toThrow(/another program/i);
    expect(background).toEqual([]);
    page = null;
    await expect(commands({ startInBackground: async () => 77 })("open", "website")).rejects.toThrow(/website\.log/);
  });

  it("says when there is no key yet", async () => {
    expect(await commands()("open", "website")).not.toMatch(/No key/);
    hasKey = false;
    expect(await commands()("open", "website")).toMatch(/No key[\s\S]*open settings/);
  });

  it("gives the address when no browser opens", async () => {
    expect(await commands({ show: async () => false })("open", "website")).toMatch(/open it themselves: http:/);
  });

  it("closes only what it started", async () => {
    const run = commands();
    expect(await run("close", "website")).toMatch(/was not started/);
    await run("open", "website");
    running.set(77, "/usr/bin/another-program");
    expect(await run("close", "website")).toMatch(/was not started/);
    expect(stopped).toEqual([]);
    await run("open", "website");
    page = null;
    await run("open", "website");
    expect(await run("close", "website")).toMatch(/closed/);
    expect(stopped).toEqual([77]);
  });
});

describe("the settings", () => {
  it("opens a private file, and never shows what is in it", async () => {
    const file = path.join(project, ".env.local");
    await commands()("open", "settings");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    const settings = (await readFile(file, "utf8")).split("\n").filter((line) => line && !line.startsWith("#"));
    expect(settings).toEqual(["ANTHROPIC_API_KEY=", "OPENAI_API_KEY=", "GEMINI_API_KEY="]);
    await writeFile(file, "OPENAI_API_KEY=sk-secret");
    expect(await commands()("open", "settings")).not.toContain("sk-secret");
    expect(await readFile(file, "utf8")).toBe("OPENAI_API_KEY=sk-secret");
    expect(shown.at(-1)).toEqual(["open", "-t", file]);
  });
});

describe("the skill", () => {
  const PLACES = [
    ["claude", ".claude/skills"],
    ["copilot", ".copilot/skills"],
    ["codex", ".agents/skills"],
    ["gemini", ".agents/skills"],
    ["opencode", ".agents/skills"],
    ["other", ".agents/skills"],
  ];

  it.each(PLACES)("installs it for %s, within the limits of the format", async (agent, place) => {
    await commands()("install", "--for", agent as string);
    const text = await readFile(path.join(home, place as string, "targem", "SKILL.md"), "utf8");
    const [, head = "", body = ""] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? [];
    expect(head).toMatch(/^name: targem$/m);
    const description = /^description: (.+)$/m.exec(head)?.[1] ?? "";
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(1024);
    expect(head).not.toContain("allowed-tools");
    expect(body).toContain(path.join(project, "skill", "translate.md"));
    expect(body).not.toContain("{{");
  });

  it("allows its own commands only when that was asked for, and only where it is known to work", async () => {
    const file = path.join(home, ".claude/skills/targem/SKILL.md");
    expect(await commands()("install", "--for", "claude", "--without-asking")).toMatch(/without asking/);
    const rules = [...(await readFile(file, "utf8")).matchAll(/^  - '(\w+)\(/gm)].map(([, tool]) => tool);
    expect(rules).toEqual(["Bash", "Read", "Edit"]);
    await commands()("install", "--for", "claude");
    expect(await readFile(file, "utf8")).not.toContain("allowed-tools");
    await expect(commands()("install", "--for", "codex", "--without-asking")).rejects.toThrow(/only for claude/);
  });

  it("follows the project to a new folder, and leaves no trace when removed", async () => {
    await commands()("install", "--for", "codex");
    project = path.join(folder, "moved");
    await commands()("install", "--for", "codex");
    const file = path.join(home, ".agents/skills/targem/SKILL.md");
    expect(await readFile(file, "utf8")).toContain(project);
    expect(await commands()("uninstall")).toContain(file);
    await expect(stat(path.dirname(file))).rejects.toThrow();
    expect(await commands()("uninstall")).toMatch(/not installed/);
  });

  it("does not touch a skill that someone else wrote", async () => {
    const file = path.join(home, ".claude/skills/targem/SKILL.md");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "mine");
    await expect(commands()("install", "--for", "claude")).rejects.toThrow(/another skill/);
    await commands()("uninstall");
    expect(await readFile(file, "utf8")).toBe("mine");
    await expect(commands()("install", "--for", "toaster")).rejects.toThrow(/claude, /);
  });
});

it("writes a command that works from any folder", () => {
  expect(commandFor("/plain/targem", "darwin")).toBe("npm --prefix /plain/targem run --silent agent --");
  expect(commandFor("/a b/it's", "linux")).toBe(`npm --prefix '/a b/it'\\''s' run --silent agent --`);
  expect(commandFor("C:\\a b", "win32")).toBe('npm --prefix "C:\\a b" run --silent agent --');
});

it("explains what a sandbox blocked", async () => {
  const blocked = new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "ENOTFOUND" }) });
  expect(describeFailure(blocked)).toMatch(/internet[\s\S]*allow/);
  const closed = path.join(folder, "closed");
  await mkdir(closed);
  await chmod(closed, 0o500);
  const error = await writeFile(path.join(closed, "x"), "").catch((reason: unknown) => reason);
  expect(describeFailure(error)).toMatch(/not allowed to write[\s\S]*closed/);
  expect(describeFailure(new Error("strem.io answered 503"))).toContain("503");
});
