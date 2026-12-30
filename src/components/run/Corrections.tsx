import { useText } from "@/components/text/TextProvider";
import { Section } from "@/components/ui/Section";
import type { Correction } from "@/lib/progress";
import { HebrewLines } from "./HebrewLines";

export function Corrections({ corrections }: { corrections: Correction[] }) {
  const text = useText();
  if (corrections.length === 0) return null;
  return (
    <Section title={text.details.corrections}>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {corrections.map(({ cue, kind, reason, before, after }, i) => (
          <li key={i} className="py-4">
            <p className="text-sm">
              <span className="font-medium">
                {text.details.line(cue)}, <bdi>{kind}</bdi>
              </span>
              {reason && <span className="text-muted">
                  : <bdi>{reason}</bdi>
                </span>}
            </p>
            <dl className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">{text.details.before}</dt>
                <dd className="text-muted line-through decoration-1">
                  <HebrewLines lines={before} />
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">{text.details.after}</dt>
                <dd>
                  <HebrewLines lines={after} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </Section>
  );
}
