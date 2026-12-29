import { randomBytes } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

/** Replaces the file in one move, so a crash never leaves half of it. */
export async function replaceFile(file: string, text: string, mode?: number): Promise<void> {
  const temporary = `${file}.${randomBytes(4).toString("hex")}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(temporary, text, { mode });
  await rename(temporary, file);
}
