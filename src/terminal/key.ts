import { existsSync, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { parseEnv } from "node:util";
import { isMissing, replaceFile } from "@/providers/files";
import { COMPANIES, type ProviderId } from "@/server/model-choice";

type Env = Record<string, string | undefined>;

/** Only this person may read a file that holds a key. */
const PRIVATE = 0o600;

const PREFIXES: [string, ProviderId][] = [
  ["sk-ant-", "anthropic"],
  ["AIza", "gemini"],
  ["sk-proj-", "openai"],
  ["sk-svcacct-", "openai"],
  ["sk-admin-", "openai"],
];

/** Null when the beginning does not tell. A plain "sk-" is used by many companies. */
export const detectCompany = (key: string): ProviderId | null =>
  PREFIXES.find(([prefix]) => key.startsWith(prefix))?.[1] ?? null;

/** What to tell a person who pasted something else. */
export const problemWithKey = (text: string): string | undefined =>
  /^[\w.~+/-]{20,}$/.test(text.trim()) ? undefined : "This does not look like an API key.";

/** Writes the key to its setting. The rest of the file, comments included, stays as it is. */
export async function saveKey(file: string, provider: ProviderId, key: string): Promise<void> {
  const line = `${COMPANIES[provider].keyName}=${key}`;
  let text = "";
  let mode = PRIVATE;
  try {
    [text, { mode }] = await Promise.all([readFile(file, "utf8"), stat(file)]);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  const setting = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${COMPANIES[provider].keyName}[ \\t]*=[^\\r\\n]*`, "gm");
  const updated = setting.test(text)
    ? text.replace(setting, () => line)
    : `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${line}\n`;
  await replaceFile(file, updated, mode & 0o777);
}

/** The settings file under the environment. An empty setting in the environment counts as missing. */
export function readEnv(file: string, env: Env = process.env): Env {
  const stored: Env = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  const set = Object.entries(env).filter(([name, value]) => value || !stored[name]);
  return { ...stored, ...Object.fromEntries(set) };
}
