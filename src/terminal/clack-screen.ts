import * as clack from "@clack/prompts";
import { Cancelled, type Choice, type Problem, type Screen, type WorkResult } from "./screen";

/** Long lists scroll inside this many lines. */
const MAX_ITEMS = 10;

async function answered<T>(question: Promise<T | typeof clack.CANCEL_SYMBOL>): Promise<T> {
  const answer = await question;
  if (clack.isCancel(answer)) throw new Cancelled();
  return answer as T;
}

/** Shows the conversation in a real terminal. */
export class ClackScreen implements Screen {
  /** `leaving` is shown when the person presses Ctrl+C while something is being done. */
  constructor(private readonly leaving: string) {}

  open(title: string, text: string): void {
    clack.intro(title);
    clack.log.message(text);
  }
  close(text: string): void {
    clack.outro(text);
  }
  say(text: string): void {
    clack.log.info(text);
  }
  warn(text: string): void {
    clack.log.warn(text);
  }

  secret(message: string, problem: Problem): Promise<string> {
    return answered(clack.password({ message, validate: (text) => problem(text ?? ""), clearOnError: true }));
  }

  ask(message: string, { placeholder, problem }: { placeholder: string; problem: Problem }): Promise<string> {
    return answered(clack.text({ message, placeholder, validate: (text) => problem(text ?? "") }));
  }

  /** The library compares values, so it gets the position of each choice. */
  async choose<T>(message: string, choices: Choice<T>[], { isSearchable = false } = {}): Promise<T> {
    const options = choices.map(({ label, hint }, value) => ({ value, label, hint }));
    const settings = { message, options, maxItems: MAX_ITEMS };
    const position = await answered(isSearchable ? clack.autocomplete({ ...settings, placeholder: "Type to filter" }) : clack.select(settings));
    const choice = choices[position];
    if (!choice) throw new Cancelled();
    return choice.value;
  }

  confirm(message: string, { initial = true } = {}): Promise<boolean> {
    return answered(clack.confirm({ message, initialValue: initial }));
  }

  async work<T>(title: string, job: (update: (text: string) => void) => Promise<WorkResult<T>>): Promise<T> {
    const spinner = clack.spinner({ indicator: "timer", cancelMessage: this.leaving });
    spinner.start(title);
    const { text, isOk, value } = await job((update) => spinner.message(update));
    if (isOk) spinner.stop(text);
    else spinner.error(text);
    return value;
  }
}
