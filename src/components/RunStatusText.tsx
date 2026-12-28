import type { RunStatus } from "@/engine/run";

const looks: Record<RunStatus, { label: string; color: string }> = {
  running: { label: "Running", color: "text-accent" },
  interrupted: { label: "Interrupted", color: "text-bad" },
  stopped: { label: "Stopped", color: "text-bad" },
  uploaded: { label: "Uploaded", color: "text-good" },
};

export function RunStatusText({ status }: { status: RunStatus }) {
  const { label, color } = looks[status];
  return (
    <span data-testid="run-status" className={`font-medium ${color}`}>
      {label}
    </span>
  );
}
