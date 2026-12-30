import type { ReactNode } from "react";
import { CopyField } from "@/components/ui/CopyField";
import { Panel } from "@/components/ui/Panel";

type KeyPanelProps = {
  companies: { name: string; keyPage: string }[];
  /** Opens the file for the key, from any folder. */
  command: string;
};

/** Shown on a person's own computer until there is a key to translate with. */
export function KeyPanel({ companies, command }: KeyPanelProps) {
  return (
    <Panel title="Add your API key to translate">
      <p className="mt-2 text-muted sm:text-lg">You do this once, and it takes a few minutes.</p>
      <ol className="mt-7 grid gap-8">
        <Step number={1} title="Get a key">
          <p>An API key is a secret code that lets Targem use an AI model. Sign in to one of these and create a key:</p>
          <ul className="flex flex-wrap gap-x-7">
            {companies.map(({ name, keyPage }) => (
              <li key={name}>
                <a
                  href={keyPage}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
          <p>A ChatGPT, Claude or Gemini subscription is not a key.</p>
        </Step>
        <Step number={2} title="Give it to Targem">
          <p>Open the Terminal app (Command Prompt on Windows), paste this line and press Enter:</p>
          <div className="mt-3 text-ink">
            <CopyField label="Line to paste" value={command} />
          </div>
          <p>A text file opens. Paste your key right after the = sign of its company, and save the file.</p>
        </Step>
        <Step number={3} title="Refresh this page">
          <p>These steps disappear, and you can translate. If they are still here, close Targem and start it again.</p>
        </Step>
      </ol>
    </Panel>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ink font-semibold text-white">
        {number}
      </span>
      <div className="min-w-0 grow">
        <h3 className="text-lg leading-9 font-semibold">{title}</h3>
        <div className="mt-1 grid gap-1 text-muted">{children}</div>
      </div>
    </li>
  );
}
