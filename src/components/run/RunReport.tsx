import { Section } from "@/components/ui/Section";
import { languageName } from "@/engine/render";
import type { RunSummary } from "@/engine/run";
import type { Lang } from "@/engine/types";
import { isMovie } from "@/engine/video";
import { HebrewLines } from "./HebrewLines";

const listFormat = new Intl.ListFormat("en", { type: "disjunction" });

function describeMissing(missing: Lang[]): string {
  return `No ${listFormat.format(missing.map(languageName))} subtitles were available, so gender and meaning are less certain.`;
}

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
  const { evidence, uncertain, warnings, missingRefs, added, conflicts, sourceLang } = summary;
  const video = isMovie(summary.episode) ? "movie" : "episode";
  const source = languageName(sourceLang);
  return (
    <>
      {uncertain.length > 0 && (
        <Section title="Uncertain lines">
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {uncertain.map(({ cue, time, text, reason }) => (
              <li key={cue} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[6rem_1fr_1fr]">
                <span className="text-sm text-muted tabular-nums">{time}</span>
                <HebrewLines lines={[text]} />
                <span dir="auto" className="w-fit max-w-full text-sm text-muted">
                  {reason}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {added.length > 0 && (
        <Section title="New in the glossary">
          <TextList items={added} />
        </Section>
      )}
      {conflicts.length > 0 && (
        <Section title="Disagreements with the glossary">
          <TextList items={conflicts} />
        </Section>
      )}
      {warnings.length > 0 && (
        <Section title="Warnings">
          <TextList items={warnings.map(({ cue, rule, detail }) => `Line ${cue}, ${rule}: ${detail}`)} />
        </Section>
      )}
      <Section title="Good to know">
        <ul className="mt-3 list-disc space-y-1 ps-5 text-muted">
          <li>
            {evidence.status === "confirmed"
              ? `The subtitles were matched to the ${video}.`
              : `Nothing in the subtitles confirmed that they belong to this ${video}, so check the first lines.`}{" "}
            {evidence.detail}
          </li>
          {missingRefs.length > 0 && <li>{describeMissing(missingRefs)}</li>}
          {sourceLang !== "eng" && <li>There were no usable English subtitles, so this was translated from {source}.</li>}
          <li>Timing comes from the {source} file and was not checked against your video.</li>
        </ul>
      </Section>
    </>
  );
}
