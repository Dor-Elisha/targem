import Link from "next/link";
import { episodeInWords } from "@/engine/episode";
import type { RunRecord, RunStatus } from "@/engine/run";

const labels: Record<RunStatus, string> = {
  running: "Translating",
  interrupted: "Stopped",
  stopped: "Stopped",
  uploaded: "Ready",
};

/** Finding the episode already translated is an answer, not a failure. */
const labelOf = ({ status, stop }: RunRecord) => (stop?.reason === "already_uploaded" ? "Already translated" : labels[status]);

export function RunList({ runs }: { runs: RunRecord[] }) {
  if (runs.length === 0) return null;
  return (
    <section aria-labelledby="translations">
      <h2 id="translations" className="text-xl font-semibold">
        Your translations
      </h2>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {runs.map((run) => (
          <li key={run.id}>
            <Link href={`/runs/${run.id}`} className="flex min-h-14 items-center justify-between gap-4 py-2 hover:bg-tint sm:text-lg">
              <span className="min-w-0 font-medium break-words">{episodeInWords(run)}</span>
              <span className={`shrink-0 ${labelOf(run) === "Stopped" ? "text-bad" : "text-muted"}`}>{labelOf(run)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
