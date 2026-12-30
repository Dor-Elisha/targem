import { useText } from "@/components/text/TextProvider";
import { Section } from "@/components/ui/Section";
import type { RunSummary } from "@/engine/run";
import { HebrewLines } from "./HebrewLines";

function TextList({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-1">
      {items.map((item) => (
        <li key={item} dir="auto" className="text-start">
          {item}
        </li>
      ))}
    </ul>
  );
}

export function RunReport({ summary }: { summary: RunSummary }) {
  const text = useText();
  const { evidence, uncertain, warnings, missingRefs, added, conflicts, sourceLang } = summary;
  return (
    <>
      {uncertain.length > 0 && (
        <Section title={text.details.uncertain}>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {uncertain.map(({ cue, time, text: line, reason }) => (
              <li key={cue} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[6rem_1fr_1fr]">
                <span className="text-sm text-muted tabular-nums">{time}</span>
                <HebrewLines lines={[line]} />
                <span dir="auto" className="w-fit max-w-full text-sm text-muted">
                  {reason}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {added.length > 0 && (
        <Section title={text.details.glossaryNew}>
          <TextList items={added} />
        </Section>
      )}
      {conflicts.length > 0 && (
        <Section title={text.details.glossaryConflicts}>
          <TextList items={conflicts} />
        </Section>
      )}
      {warnings.length > 0 && (
        <Section title={text.details.warnings}>
          <TextList items={warnings.map(({ cue, rule, detail }) => `${text.details.line(cue ?? 0)}, ${rule}: ${detail}`)} />
        </Section>
      )}
      <Section title={text.details.goodToKnow}>
        <ul className="mt-3 list-disc space-y-1 ps-5 text-muted">
          <li>
            {evidence.status === "confirmed"
              ? text.details.confirmed(summary.episode)
              : text.details.unconfirmed(summary.episode)}{" "}
            <bdi className="rtl:block">{evidence.detail}</bdi>
          </li>
          {missingRefs.length > 0 && <li>{text.details.missing(missingRefs)}</li>}
          {sourceLang !== "eng" && <li>{text.details.otherSource(sourceLang)}</li>}
          <li>{text.details.timing(sourceLang)}</li>
        </ul>
      </Section>
    </>
  );
}
