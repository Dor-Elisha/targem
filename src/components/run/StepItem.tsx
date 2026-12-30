import { useText } from "@/components/text/TextProvider";
import { Chevron } from "@/components/ui/Chevron";
import type { Activity, StepProgress, StepStatus } from "@/lib/progress";

const colors: Record<StepStatus, string> = {
  waiting: "text-muted",
  working: "font-semibold text-accent",
  done: "text-muted",
  stopped: "font-semibold text-bad",
};

/** One line of the log. Like everything the agents write, it is in English in both languages. */
function ActivityRow({ activity }: { activity: Activity }) {
  switch (activity.type) {
    case "model_call": {
      const { inputTokens, cachedTokens, outputTokens, ms } = activity;
      return (
        <li data-testid="model-call" className="text-muted tabular-nums">
          Model call: {(inputTokens + cachedTokens).toLocaleString("en")} tokens in
          {cachedTokens > 0 && ` (${cachedTokens.toLocaleString("en")} cached)`}, {outputTokens.toLocaleString("en")} out,{" "}
          {(ms / 1000).toFixed(1)} s
        </li>
      );
    }
    case "tool_call":
      return (
        <li>
          <span className="font-medium">{activity.tool}</span>
          {activity.isError && <span className="ms-2 text-bad">Returned an error</span>}
          <pre dir="auto" className="mt-1 max-h-48 overflow-y-auto rounded bg-tint p-2 text-xs break-words whitespace-pre-wrap">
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
  const text = useText();
  const heading = (
    <>
      <span className="font-semibold">{text.details.steps[step.name]}</span>
      <span className={`ms-auto text-sm ${colors[step.status]}`}>{text.details.stepStatuses[step.status]}</span>
    </>
  );
  const row = "flex min-h-11 items-center gap-3";
  return (
    <li data-testid={`step-${step.name}`} className="py-1">
      {step.activity.length === 0 ? (
        <div className={row}>{heading}</div>
      ) : (
        <details className="group">
          <summary className={`${row} list-none [&::-webkit-details-marker]:hidden`}>
            {heading}
            <Chevron className="text-muted transition-transform group-open:rotate-180" />
          </summary>
          <ul dir="ltr" className="mb-3 space-y-2 text-sm">
            {step.activity.map((activity, i) => (
              <ActivityRow key={i} activity={activity} />
            ))}
          </ul>
        </details>
      )}
      {step.summary && (
        <p className="mb-2 text-sm break-words text-muted">
          <bdi>{step.summary}</bdi>
        </p>
      )}
    </li>
  );
}
