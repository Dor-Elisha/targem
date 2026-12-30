import Link from "next/link";
import { Section } from "@/components/ui/Section";
import type { RunRecord } from "@/engine/run";
import { currentText } from "@/server/text";

/** Finding the episode already translated is an answer, not a failure. */
const isAnswered = ({ stop }: RunRecord) => stop?.reason === "already_uploaded";
const hasStopped = (run: RunRecord) => !isAnswered(run) && (run.status === "stopped" || run.status === "interrupted");

/** Stays on the server, because a stored run also says what it cost and who started it. */
export async function RunList({ runs }: { runs: RunRecord[] }) {
  const text = await currentText();
  if (runs.length === 0) return null;
  return (
    <Section title={text.home.yourTranslations}>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {runs.map((run) => (
          <li key={run.id}>
            <Link href={`/runs/${run.id}`} className="flex min-h-14 items-center justify-between gap-4 py-2 hover:bg-tint sm:text-lg">
              <span className="min-w-0 font-medium break-words">{text.video(run)}</span>
              <span className={`shrink-0 ${hasStopped(run) ? "text-bad" : "text-muted"}`}>
                {isAnswered(run) ? text.alreadyTranslated : text.home.statuses[run.status]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
