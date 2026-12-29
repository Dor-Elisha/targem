import { HebrewLines } from "./HebrewLines";
import type { Correction } from "@/lib/progress";
import { ReportSection } from "./ReportSection";

export function Corrections({ corrections }: { corrections: Correction[] }) {
  if (corrections.length === 0) return null;
  return (
    <ReportSection title="Corrections">
      <ul className="divide-y divide-line border-y border-line">
        {corrections.map(({ cue, kind, reason, before, after }, i) => (
          <li key={i} className="py-4">
            <p className="text-sm">
              <span className="font-medium">
                Line {cue}, {kind}
              </span>
              {reason && <span className="text-muted">
                  : <bdi>{reason}</bdi>
                </span>}
            </p>
            <dl className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">Before</dt>
                <dd className="text-muted line-through decoration-1">
                  <HebrewLines lines={before} />
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">After</dt>
                <dd>
                  <HebrewLines lines={after} />
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </ReportSection>
  );
}
