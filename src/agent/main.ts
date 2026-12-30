import { tmpdir } from "node:os";
import path from "node:path";
import { createInventedDeps } from "@/providers/fake/invented-series";
import { FileLibrary } from "@/providers/storage/file-library";
import { StremioSource } from "@/providers/stremio/catalog";
import { commandFor } from "@/server/command-line";
import { inFiles } from "@/server/local";
import { chooseModel } from "@/server/model-choice";
import { Downloads } from "@/terminal/downloads";
import { readEnv } from "@/terminal/key";
import { runCommand } from "./commands";
import { describeFailure } from "./failure";
import { installCommands } from "./install";
import { openCommands } from "./open";
import { realSystem } from "./system";

const project = path.join(import.meta.dirname, "../..");

function run(args: string[]): Promise<string> {
  // An invented series, for trying the commands themselves.
  const isFake = process.env.TARGEM_FAKE === "1";
  const root = isFake ? path.join(tmpdir(), "targem-fake") : path.join(project, "data");
  const system = realSystem();
  const stores = inFiles(root);
  const envFile = path.join(isFake ? root : project, ".env.local");
  // Only whether there is a key. The key itself is never printed.
  const hasKey = () => isFake || Boolean(chooseModel(readEnv(envFile)));
  return runCommand(args, {
    source: isFake ? createInventedDeps(stores).source : new StremioSource(),
    library: new FileLibrary(root),
    glossaries: stores.glossaries,
    downloads: new Downloads(),
    root,
    now: () => new Date(),
    command: commandFor(project, system.platform),
    extra: { ...openCommands({ system, project, root, envFile, isFake, hasKey }), ...installCommands({ system, project }) },
  });
}

run(process.argv.slice(2)).then(
  (text) => void process.stdout.write(`${text}\n`),
  (error: unknown) => {
    process.stdout.write(`${describeFailure(error)}\n`);
    process.exitCode = 1;
  },
);
