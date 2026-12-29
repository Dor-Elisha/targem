import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { commands } from "./commands";
import { installCommands } from "./install";
import { openCommands } from "./open";
import { realSystem } from "./system";

const folder = path.join(import.meta.dirname, "../../skill");
const names = await readdir(folder);
const guides = await Promise.all([...names, "../README.md"].map(async (name) => ({ name, text: await readFile(path.join(folder, name), "utf8") })));
const options = { system: realSystem(), project: "", root: "", envFile: "", isFake: false, hasKey: () => true };
const known = Object.keys({ ...commands, ...openCommands(options), ...installCommands(options) });

it.each(guides)("$name names only commands that exist", ({ text }) => {
  const used = [...text.matchAll(/(?:npm run agent --|\{\{command\}\}) ([a-z]+)/g)].map(([, name]) => name);
  expect(used.filter((name) => !known.includes(name ?? ""))).toEqual([]);
});

it.each(guides)("$name names only files that exist", ({ text }) => {
  const files = [...text.matchAll(/(?:skill\/|\{\{guides\}\}|`)([a-z]+\.md)/g)].map(([, name]) => name ?? "");
  expect(files.filter((name) => !existsSync(path.join(folder, name)))).toEqual([]);
});

it.each(guides.filter(({ name }) => name !== "../README.md"))("$name is short, and holds nothing private", ({ text }) => {
  expect(text.split("\n").length).toBeLessThan(200);
  expect(text).not.toMatch(/\/Users\/|\/home\/|[\w.]+@[\w-]+\.\w|sk-[a-z]|AIza/);
});

it("explains every command that an agent needs for an episode", () => {
  const text = guides.map((guide) => guide.text).join("\n");
  for (const name of known) expect(text).toMatch(new RegExp(`(--|\`)[ ]?${name}\\b`));
});
