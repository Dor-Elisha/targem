import { languageName } from "@/engine/render";
import type { RunSummary } from "@/engine/run";
import type { Lang } from "@/engine/types";
import { HebrewLines } from "./HebrewLines";
import { ReportSection } from "./ReportSection";

const listFormat = new Intl.ListFormat("en", { type: "disjunction" });

function describeMissing(missing: Lang[]): string {
  return `No ${listFormat.format(missing.map(languageName))} subtitles were available, so gender and meaning are less certain.`;
}

function TextList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1">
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
  const source = languageName(sourceLang);
  return (
    <>
      {uncertain.length > 0 && (
        <ReportSection title="Uncertain lines">
          <ul className="divide-y divide-line border-y border-line">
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
        </ReportSection>
      )}
      {added.length > 0 && (
        <ReportSection title="New in the glossary">
          <TextList items={added} />
        </ReportSection>
      )}
      {conflicts.length > 0 && (
        <ReportSection title="Disagreements with the glossary">
          <TextList items={conflicts} />
        </ReportSection>
      )}
      {warnings.length > 0 && (
        <ReportSection title="Warnings">
          <TextList items={warnings.map(({ cue, rule, detail }) => `Line ${cue}, ${rule}: ${detail}`)} />
        </ReportSection>
      )}
      <ReportSection title="Good to know">
        <ul className="list-disc space-y-1 ps-5 text-muted">
          <li>
            {evidence.status === "confirmed"
              ? "The subtitles were matched to the episode."
              : "Nothing in the subtitles confirmed that they belong to this episode, so check the first lines."}{" "}
            {evidence.detail}
          </li>
          {missingRefs.length > 0 && <li>{describeMissing(missingRefs)}</li>}
          {sourceLang !== "eng" && <li>There were no usable English subtitles, so this was translated from {source}.</li>}
          <li>Timing comes from the {source} file and was not checked against your video.</li>
        </ul>
      </ReportSection>
    </>
  );
}
