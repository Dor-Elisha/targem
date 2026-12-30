import type { ReactNode } from "react";
import { CopyField } from "@/components/ui/CopyField";
import { Section } from "@/components/ui/Section";
import { TextLink } from "@/components/ui/TextLink";
import { currentText } from "@/server/text";

type KeyPanelProps = {
  companies: { name: string; keyPage: string }[];
  /** Opens the file for the key, from any folder. */
  command: string;
};

/** Shown on a person's own computer until there is a key to translate with. */
export async function KeyPanel({ companies, command }: KeyPanelProps) {
  const { key } = await currentText();
  return (
    <Section title={key.title}>
      <p className="mt-2 text-muted sm:text-lg">{key.note}</p>
      <ol className="mt-7 grid gap-8">
        <Step number={1} title={key.get}>
          <p>{key.getText}</p>
          <ul className="flex flex-wrap gap-x-7">
            {companies.map(({ name, keyPage }) => (
              <li key={name}>
                <TextLink href={keyPage} target="_blank" rel="noreferrer">
                  {name}
                </TextLink>
              </li>
            ))}
          </ul>
          <p>{key.getNote}</p>
        </Step>
        <Step number={2} title={key.give}>
          <p>{key.giveText}</p>
          <div className="mt-3 text-ink">
            <CopyField label={key.line} value={command} />
          </div>
          <p>{key.giveNote}</p>
        </Step>
        <Step number={3} title={key.refresh}>
          <p>{key.refreshText}</p>
        </Step>
      </ol>
    </Section>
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
