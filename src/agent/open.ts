import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { parseJson } from "@/providers/stored-json";
import { COMPANIES } from "@/server/model-choice";
import { quote, type System } from "./system";
import { Explained, type Command } from "./tools";

const ADDRESS = "http://127.0.0.1:3200";
const TITLE = "<title>Targem";
const START_TRIES = 60;
const START_PAUSE_MS = 1000;
const PRIVATE = 0o600;
const EXECUTABLE = 0o755;

/** Only what a person has to fill in. `.env.example` also explains how to put the app online. */
const SETTINGS = [
  "# Put your API key right after the = of its company, and save this file. One key is enough.",
  ...Object.values(COMPANIES).map(({ keyName }) => `${keyName}=`),
  "",
].join("\n");

/** Terminals of Linux, and what each needs before the program it should run. */
const LINUX_TERMINALS = [["x-terminal-emulator", "-e"], ["gnome-terminal", "--"], ["konsole", "-e"], ["xterm", "-e"]] as const;

type OpenOptions = {
  system: System;
  project: string;
  root: string;
  /** The new window has to use the invented series as well. */
  isFake: boolean;
  /** Whether the website has a key to work with. */
  hasKey: () => boolean;
};

const processSchema = z.object({ pid: z.number().int().positive() });

class Opener {
  constructor(private readonly options: OpenOptions) {}

  async terminal(): Promise<string> {
    const { system, project } = this.options;
    if (await this.openTerminal()) {
      return "A new window is open, and Targem is running in it. Tell the person to look for it, and that the key is typed there and never here.";
    }
    const line = `cd ${quote(project, system.platform)} && npm run terminal`;
    return `No window could be opened from here. Give the person this one line to paste into a terminal window:\n${line}`;
  }

  async website(): Promise<string> {
    const { system, project, root } = this.options;
    const page = await system.getPage(ADDRESS);
    if (page !== null && !page.includes(TITLE)) {
      throw new Explained(`Another program already uses ${ADDRESS}. Ask the person to close it. Do not close it yourself.`);
    }
    if (page === null) {
      const log = path.join(root, "website.log");
      await mkdir(root, { recursive: true });
      const next = path.join(project, "node_modules", "next", "dist", "bin", "next");
      const pid = await system.startInBackground(system.node, [next, "dev", "-H", "127.0.0.1", "-p", "3200"], { folder: project, log });
      await writeFile(this.processFile, JSON.stringify({ pid }));
      if (!(await this.isAnswering())) throw new Explained(`The website did not start. The reason is in ${log}`);
    }
    const isOpen = await this.show(ADDRESS);
    const text = isOpen
      ? `The website is open in the browser: ${ADDRESS}\nIt works until the computer is turned off, or until close website.`
      : `The website is running, but no browser could be opened from here. Ask the person to open it themselves: ${ADDRESS}`;
    if (this.options.hasKey()) return text;
    return `${text}\nNo key was found, so nothing can be translated there yet. Use open settings, and after the person has saved: close website, and open website again.`;
  }

  async closeWebsite(): Promise<string> {
    const { system } = this.options;
    const text = await readFile(this.processFile, "utf8").catch(() => "");
    const pid = processSchema.safeParse(parseJson(text)).data?.pid;
    // After a restart of the computer the same number can belong to another program.
    const command = pid === undefined ? null : await system.commandOf(pid);
    const isOurs = command !== null && (system.platform === "win32" ? /node/i : /next/).test(command);
    await rm(this.processFile, { force: true });
    if (pid === undefined || !isOurs) return "The website was not started from here, so there is nothing to close.";
    await system.stop(pid);
    return "The website is closed.";
  }

  async settings(): Promise<string> {
    const { project, system } = this.options;
    const file = path.join(project, ".env.local");
    try {
      await writeFile(file, SETTINGS, { flag: "wx", mode: PRIVATE });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const isOpen = await (system.platform === "darwin" ? system.show("open", ["-t", file])
      : system.platform === "win32" ? system.show("notepad.exe", [file])
      : this.show(file));
    const where = isOpen ? "The settings are open in a text editor." : `Ask the person to open this file: ${file}`;
    return `${where} The key goes right after the = of its company, and then the file is saved. Do not read this file, and never ask for the key here.`;
  }

  private get processFile(): string {
    return path.join(this.options.root, "website.json");
  }

  private async isAnswering(): Promise<boolean> {
    const { system } = this.options;
    for (let attempt = 0; attempt < START_TRIES; attempt++) {
      if ((await system.getPage(ADDRESS))?.includes(TITLE)) return true;
      await system.wait(START_PAUSE_MS);
    }
    return false;
  }

  /** Opens a file or an address with the program that the person uses for it. */
  private async show(target: string): Promise<boolean> {
    const { platform, show, has } = this.options.system;
    if (platform === "darwin") return show("open", [target]);
    if (platform === "win32") return show("explorer.exe", [target]);
    return (await has("xdg-open")) && show("xdg-open", [target]);
  }

  private async openTerminal(): Promise<boolean> {
    const { system, root } = this.options;
    const { platform } = system;
    if (platform === "win32") return this.show(await this.script("targem.cmd"));
    if (platform === "darwin") return this.show(await this.script("targem.command"));
    const script = await this.script("targem.sh");
    await mkdir(root, { recursive: true });
    for (const [name, option] of LINUX_TERMINALS) {
      if ((await system.has(name)) && (await system.show(name, [option, script]))) return true;
    }
    return false;
  }

  /** A small program that the new window runs. It uses the same Node as this one. */
  private async script(name: string): Promise<string> {
    const { system, project, root, isFake } = this.options;
    const folder = path.dirname(system.node);
    const file = path.join(root, name);
    const lines =
      system.platform === "win32"
        ? ["@echo off", ...(isFake ? ["set TARGEM_FAKE=1"] : []), `set "PATH=${folder};%PATH%"`, `cd /d "${project}"`, "call npm run terminal", "pause", ""]
        : [
            "#!/bin/sh",
            ...(isFake ? ["export TARGEM_FAKE=1"] : []),
            `export PATH=${quote(folder, system.platform)}:"$PATH"`,
            `cd ${quote(project, system.platform)} && npm run terminal`,
            "",
          ];
    await mkdir(root, { recursive: true });
    await writeFile(file, lines.join(system.platform === "win32" ? "\r\n" : "\n"));
    await chmod(file, EXECUTABLE);
    return file;
  }
}

export function openCommands(options: OpenOptions): Record<string, Command> {
  const opener = new Opener(options);
  const open: Command = {
    usage: "open terminal | website | settings",
    async run([what]) {
      if (what === "terminal") return opener.terminal();
      if (what === "website") return opener.website();
      if (what === "settings") return opener.settings();
      throw new Explained(`Use it like this: ${this.usage}`);
    },
  };
  const close: Command = {
    usage: "close website",
    async run([what]) {
      if (what !== "website") throw new Explained(`Use it like this: ${this.usage}`);
      return opener.closeWebsite();
    },
  };
  return { open, close };
}
