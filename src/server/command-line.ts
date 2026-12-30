/** A path as one word of a command line. */
export function quote(text: string, platform: NodeJS.Platform): string {
  if (/^[\w./:@+-]+$/.test(text)) return text;
  return platform === "win32" ? `"${text}"` : `'${text.replaceAll("'", `'\\''`)}'`;
}

/** What comes before the name of a command, so that it works from any folder. */
export const commandFor = (project: string, platform: NodeJS.Platform): string =>
  `npm --prefix ${quote(project, platform)} run --silent agent --`;
