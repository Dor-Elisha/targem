import { execFile, spawn } from "node:child_process";
import { openSync } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { pause } from "@/server/local";

/** What answers at an address. `silent`: something is there, and did not answer in time. */
export type Page = { state: "closed" } | { state: "silent" } | { state: "open"; text: string };

/** What the commands need from the computer. Tests replace it. */
export type System = {
  platform: NodeJS.Platform;
  home: string;
  /** The path of the Node that runs now. */
  node: string;
  /** Opens a window. False when that did not work. */
  show: (command: string, args: string[]) => Promise<boolean>;
  has: (command: string) => Promise<boolean>;
  /** Goes on after this process has ended. */
  startInBackground: (command: string, args: string[], options: { folder: string; log: string }) => Promise<number>;
  /** How a running process was started, or null when there is none. */
  commandOf: (pid: number) => Promise<string | null>;
  /** Ends a process that was started in the background, with everything it started. */
  stop: (pid: number) => Promise<void>;
  getPage: (address: string) => Promise<Page>;
  wait: (ms: number) => Promise<void>;
  /** Milliseconds from any moment. */
  now: () => number;
};

/** A window that is still open after this time did open. */
const OPENED_MS = 1500;
const PAGE_TIMEOUT_MS = 20_000;

const output = (command: string, args: string[]) =>
  new Promise<string | null>((resolve) => {
    execFile(command, args, (error, stdout) => resolve(error ? null : stdout.trim() || null));
  });

export function realSystem(): System {
  const { platform } = process;
  const isWindows = platform === "win32";
  return {
    platform,
    home: homedir(),
    node: process.execPath,
    show: (command, args) =>
      new Promise((resolve) => {
        const child = spawn(command, args, { detached: true, stdio: "ignore" });
        const timer = setTimeout(() => resolve(true), OPENED_MS);
        const finish = (isOpen: boolean) => {
          clearTimeout(timer);
          resolve(isOpen);
        };
        child.on("error", () => finish(false));
        // Explorer reports a failure also when it worked.
        child.on("exit", (code) => finish(code === 0 || isWindows));
        child.unref();
      }),
    has: async (command) => {
      const folders = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
      const found = await Promise.all(folders.map((folder) => access(path.join(folder, command)).then(() => true, () => false)));
      return found.includes(true);
    },
    startInBackground: (command, args, { folder, log }) =>
      new Promise((resolve, reject) => {
        const file = openSync(log, "w");
        const child = spawn(command, args, { cwd: folder, detached: true, stdio: ["ignore", file, file] });
        child.on("error", reject);
        child.on("spawn", () => resolve(child.pid ?? 0));
        child.unref();
      }),
    commandOf: (pid) =>
      isWindows
        ? output("powershell", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`])
        : output("ps", ["-o", "command=", "-p", String(pid)]),
    stop: async (pid) => {
      if (isWindows) await output("taskkill", ["/PID", String(pid), "/T", "/F"]);
      else process.kill(-pid, "SIGTERM");
    },
    getPage: async (address) => {
      try {
        const response = await fetch(address, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
        return { state: "open", text: await response.text() };
      } catch (error) {
        return { state: (error as Error).name === "TimeoutError" ? "silent" : "closed" };
      }
    },
    wait: pause,
    now: () => performance.now(),
  };
}

/** A path as one word of a command line. */
export function quote(text: string, platform: NodeJS.Platform): string {
  if (/^[\w./:@+-]+$/.test(text)) return text;
  return platform === "win32" ? `"${text}"` : `'${text.replaceAll("'", `'\\''`)}'`;
}

/** What comes before the name of a command, so that it works from any folder. */
export const commandFor = (project: string, platform: NodeJS.Platform): string =>
  `npm --prefix ${quote(project, platform)} run --silent agent --`;
