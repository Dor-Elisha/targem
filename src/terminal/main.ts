import { appendFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { format } from "node:util";
import { createInventedDeps } from "@/providers/fake/invented-series";
import { FileLibrary } from "@/providers/storage/file-library";
import { StremioSource } from "@/providers/stremio/catalog";
import { inFiles, localDeps } from "@/server/local";
import { ClackScreen } from "./clack-screen";
import { Downloads } from "./downloads";
import { runFlow, STOPPED } from "./flow";
import { JobStore } from "./job";
import { readEnv } from "./key";
import { Translator } from "./translator";

const project = path.join(import.meta.dirname, "../..");

async function main(): Promise<void> {
  // An invented series and no real key, for trying the terminal itself.
  const isFake = process.env.TARGEM_FAKE === "1";
  const root = isFake ? path.join(tmpdir(), "targem-fake") : path.join(project, "data");
  mkdirSync(root, { recursive: true });
  // Details of a failure would break the screen, so they go to a file.
  console.error = (...details: unknown[]) => {
    try {
      appendFileSync(path.join(root, "terminal.log"), `${new Date().toISOString()} ${format(...details)}\n`);
    } catch {
      // A full disk must not turn the handling of one failure into another.
    }
  };
  // The spinner listens to these signals only to show a message, and that keeps the process alive.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(signal, () => process.exit(0));

  const stores = inFiles(root);
  const library = new FileLibrary(root);
  const fake = isFake ? { ...createInventedDeps(stores), library } : null;
  const envFile = path.join(isFake ? root : project, ".env.local");
  await runFlow({
    screen: new ClackScreen(STOPPED),
    envFile,
    readEnv: () => readEnv(envFile, isFake ? {} : process.env),
    catalog: fake?.source ?? new StremioSource(),
    library,
    downloads: new Downloads(),
    jobs: new JobStore(root),
    createTranslator: (choice) =>
      new Translator({ createDeps: () => fake ?? localDeps(root, stores, choice), runs: stores.runs, library, kv: stores.kv }),
  });
}

if (process.stdin.isTTY && process.stdout.isTTY) {
  main().catch((error: unknown) => {
    console.error("The terminal stopped:", error);
    process.stdout.write("\nSomething went wrong. Your progress is saved, and the details are in data/terminal.log.\n");
    process.exitCode = 1;
  });
} else {
  process.stdout.write("Run this in a terminal window.\n");
  process.exitCode = 1;
}
