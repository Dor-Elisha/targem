import type { Activity, StepProgress, StepStatus } from "./progress";

const looks: Record<StepStatus, { symbol: string; label: string; color: string }> = {
  waiting: { symbol: "○", label: "Waiting", color: "text-muted" },
  working: { symbol: "●", label: "Working", color: "text-accent" },
  done: { symbol: "✓", label: "Done", color: "text-good" },
  stopped: { symbol: "✕", label: "Stopped", color: "text-bad" },
};

export const stepNames: Record<StepProgress["name"], string> = {
  locate: "Locate",
  analyze: "Analyze",
  translate: "Translate",
  review: "Review",
  check: "Check",
  publish: "Publish",
};

function ActivityRow({ activity }: { activity: Activity }) {
  switch (activity.type) {
    case "model_call": {
      const { inputTokens, cachedTokens, outputTokens, costUsd, ms } = activity;
      return (
        <li data-testid="model-call" className="text-muted tabular-nums">
          Model call: {(inputTokens + cachedTokens).toLocaleString("en")} tokens in
          {cachedTokens > 0 && ` (${cachedTokens.toLocaleString("en")} cached)`}, {outputTokens.toLocaleString("en")} out,{" "}
          {(ms / 1000).toFixed(1)} s, ${costUsd.toFixed(3)}
        </li>
      );
    }
    case "tool_call":
      return (
        <li>
          <span className="font-medium">{activity.tool}</span>
          {activity.isError && <span className="ms-2 text-bad">Returned an error</span>}
          <pre dir="auto" className="mt-1 max-h-48 overflow-y-auto rounded bg-canvas p-2 text-xs break-words whitespace-pre-wrap">
            {JSON.stringify(activity.input)}
            {"\n→ "}
            {activity.result}
          </pre>
        </li>
      );
    case "review": {
      const { length } = activity.issues;
      const found = length === 0 ? "no problems" : `${length} ${length === 1 ? "problem" : "problems"}`;
      return (
        <li>
          Round {activity.round}: {found}
        </li>
      );
    }
  }
}

export function StepItem({ step }: { step: StepProgress }) {
  const { symbol, label, color } = looks[step.status];
  const heading = (
    <>
      <span aria-hidden="true" className={`w-4 text-center ${color}`}>
        {symbol}
      </span>
      <span className="font-medium">{stepNames[step.name]}</span>
      <span className={`ms-auto text-sm ${color}`}>{label}</span>
    </>
  );
  const row = "flex min-h-11 items-center gap-3";
  return (
    <li data-testid={`step-${step.name}`} className="px-4 py-1">
      {step.activity.length === 0 ? (
        <div className={row}>{heading}</div>
      ) : (
        <details className="group">
          <summary className={`${row} list-none [&::-webkit-details-marker]:hidden`}>
            {heading}
            <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
              ⌄
            </span>
          </summary>
          <ul className="mb-3 space-y-2 ps-7 text-sm">
            {step.activity.map((activity, i) => (
              <ActivityRow key={i} activity={activity} />
            ))}
          </ul>
        </details>
      )}
      {step.summary && <p className="mb-2 ps-7 text-sm break-words text-muted">{step.summary}</p>}
    </li>
  );
}
