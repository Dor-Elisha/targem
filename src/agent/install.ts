import { readFile, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import { isMissing, replaceFile } from "@/providers/storage/files";
import { commandFor } from "@/server/command-line";
import type { System } from "./system";
import { Explained, type Command } from "./tools";

const TEMPLATE = path.join(import.meta.dirname, "../../skill/SKILL.template.md");
/** Shows that Targem wrote the file, and may replace or remove it. */
const MARK = "<!-- Written by Targem. It is replaced when Targem is installed again. -->";

const SHARED = ".agents/skills";
/** Where each agent looks for the skills of a person, and how it notices a new one. */
const AGENTS: Record<string, { folder: string; notice: string }> = {
  claude: { folder: ".claude/skills", notice: "Claude Code notices it by itself." },
  codex: { folder: SHARED, notice: "Codex notices it by itself, or after a restart." },
  gemini: { folder: SHARED, notice: "Gemini CLI notices it in a new session, or after /skills reload." },
  copilot: { folder: ".copilot/skills", notice: "Copilot notices it in a new chat." },
  opencode: { folder: SHARED, notice: "OpenCode notices it in a new session." },
  other: { folder: SHARED, notice: "Many agents read this shared folder. If yours does not, ask how it loads skills." },
};

type InstallOptions = { system: System; project: string };

const yamlText = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** Lets Claude Code run the commands and write the translation without a question for each. Nothing else is allowed. */
function permissions({ system, project }: InstallOptions): string[] {
  const work = path.join(project, "data", "agent").replaceAll("\\", "/").replace(/^\/*/, "//");
  const rules = [`Bash(${commandFor(project, system.platform)} *)`, `Read(${work}/**)`, `Edit(${work}/**)`];
  return ["allowed-tools:", ...rules.map((rule) => `  - ${yamlText(rule)}`)];
}

async function readSkill(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export function installCommands(options: InstallOptions): Record<string, Command> {
  const { system, project } = options;
  const fileIn = (folder: string) => path.join(system.home, folder, "targem", "SKILL.md");

  const install: Command = {
    usage: `install --for ${Object.keys(AGENTS).join(" | ")} [--without-asking]`,
    async run([option, name = "", permission]) {
      const agent = option === "--for" && Object.hasOwn(AGENTS, name) ? AGENTS[name] : undefined;
      if (!agent) throw new Explained(`Choose one: ${Object.keys(AGENTS).join(", ")}. For example: install --for claude`);
      const isAllowed = permission === "--without-asking";
      if (isAllowed && name !== "claude") throw new Explained("--without-asking works only for claude. Install without it.");
      const file = fileIn(agent.folder);
      const current = await readSkill(file);
      if (current !== null && !current.includes(MARK)) {
        throw new Explained(`There is already another skill with this name, so nothing was changed: ${file}`);
      }
      const values: Record<string, string> = {
        "\n{{permissions}}": isAllowed ? `\n${permissions(options).join("\n")}` : "",
        "{{mark}}": MARK,
        "{{project}}": project,
        "{{guides}}": path.join(project, "skill") + path.sep,
        "{{command}}": commandFor(project, system.platform),
      };
      const template = await readFile(TEMPLATE, "utf8");
      const text = Object.entries(values).reduce((result, [key, value]) => result.replaceAll(key, () => value), template);
      await replaceFile(file, text);
      const allowed = isAllowed ? "\nTargem's own commands now run without asking each time." : "";
      return `Installed: ${file}${allowed}\n${agent.notice} From now on the person can simply ask for a translation, in any folder.`;
    },
  };

  const uninstall: Command = {
    usage: "uninstall",
    async run() {
      const removed: string[] = [];
      for (const folder of new Set(Object.values(AGENTS).map((agent) => agent.folder))) {
        const file = fileIn(folder);
        if (!(await readSkill(file))?.includes(MARK)) continue;
        await rm(file);
        // A folder in which the person keeps something else stays.
        await rmdir(path.dirname(file)).catch(() => undefined);
        removed.push(file);
      }
      return removed.length > 0 ? `Removed:\n${removed.join("\n")}` : "The skill is not installed.";
    },
  };
  return { install, uninstall };
}
