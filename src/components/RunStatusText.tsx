import type { RunStatus } from "@/engine/run";
import type { RunDetails } from "@/lib/run-view";

const looks: Record<RunStatus, { label: string; color: string }> = {
  running: { label: "Running", color: "text-accent" },
  interrupted: { label: "Interrupted", color: "text-bad" },
  stopped: { label: "Stopped", color: "text-bad" },
  uploaded: { label: "Uploaded", color: "text-good" },
};

/** Finding the episode in the cloud is an answer, not a failure. */
const alreadyUploaded = { label: "Already uploaded", color: "text-good" };

export function RunStatusText({ run }: { run: Pick<RunDetails, "status" | "stop"> }) {
  const { label, color } = run.stop?.reason === "already_uploaded" ? alreadyUploaded : looks[run.status];
  return (
    <span data-testid="run-status" className={`font-medium ${color}`}>
      {label}
    </span>
  );
}
