export type Choice<T> = { value: T; label: string; hint?: string };
/** What to tell the person about an answer that cannot be used. */
export type Problem = (text: string) => string | undefined;
export type WorkResult<T> = { text: string; isOk: boolean; value: T };

/** Everything the conversation can show or ask. */
export interface Screen {
  open(title: string, text: string): void;
  close(text: string): void;
  say(text: string): void;
  warn(text: string): void;
  /** Never shows what is typed. */
  secret(message: string, problem: Problem): Promise<string>;
  ask(message: string, options: { placeholder: string; problem: Problem }): Promise<string>;
  choose<T>(message: string, choices: Choice<T>[], options?: { isSearchable?: boolean }): Promise<T>;
  confirm(message: string, options?: { initial?: boolean }): Promise<boolean>;
  /** Shows that something is being done, and its result at the end. */
  work<T>(title: string, job: (update: (text: string) => void) => Promise<WorkResult<T>>): Promise<T>;
}

/** The person pressed Ctrl+C or Escape at a question. */
export class Cancelled extends Error {}
