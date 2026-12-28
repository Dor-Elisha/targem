import Link from "next/link";
import type { RunRecord } from "@/engine/run";
import { RunStatusText } from "./RunStatusText";

function noteOn({ stop, summary }: RunRecord): string | null {
  if (stop) return stop.message;
  if (!summary) return null;
  const { length } = summary.uncertain;
  return length === 0 ? "No uncertain lines" : `${length} uncertain ${length === 1 ? "line" : "lines"}`;
}

export function RunList({ runs }: { runs: RunRecord[] }) {
  return (
    <section aria-labelledby="recent" className="mt-12">
      <h2 id="recent" className="text-xl font-semibold">
        Recent runs
      </h2>
      {runs.length === 0 ? (
        <p className="mt-3 text-muted">Runs appear here, with what each agent did and what it cost.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {runs.map((run) => (
            <li key={run.id}>
              <Link href={`/runs/${run.id}`} className="grid gap-x-4 py-3 hover:bg-surface sm:grid-cols-[1fr_auto]">
                <span className="min-w-0 font-medium break-words">{run.input}</span>
                <span>
                  <RunStatusText status={run.status} />
                  <span className="ms-3 text-muted tabular-nums">${run.spentUsd.toFixed(2)}</span>
                </span>
                <span className="min-w-0 text-sm break-words text-muted">{noteOn(run)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
