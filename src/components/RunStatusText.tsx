import type { RunStatus } from "@/engine/run";
import type { RunDetails } from "@/lib/run-view";

const looks: Record<RunStatus, { label: string; color: string }> = {
  running: { label: "Running", color: "text-accent" },
  interrupted: { label: "Interrupted", color: "text-bad" },
  stopped: { label: "Stopped", color: "text-bad" },
  uploaded: { label: "Ready", color: "text-good" },
};

/** Finding the episode already translated is an answer, not a failure. */
const alreadyUploaded = { label: "Already translated", color: "text-good" };

type Outcome = Pick<RunDetails, "status" | "stop">;

const lookOf = ({ status, stop }: Outcome) => (stop?.reason === "already_uploaded" ? alreadyUploaded : looks[status]);

export const statusLabel = (run: Outcome): string => lookOf(run).label;

export function RunStatusText({ run }: { run: Outcome }) {
  const { label, color } = lookOf(run);
  return (
    <span data-testid="run-status" className={`font-medium ${color}`}>
      {label}
    </span>
  );
}
