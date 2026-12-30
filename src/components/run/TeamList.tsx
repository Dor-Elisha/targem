import { useText } from "@/components/text/TextProvider";
import type { VideoRef } from "@/engine/types";
import { AGENTS, type Stage } from "@/lib/stage";
import { Ring } from "./Ring";
import { Robot } from "./Robot";

type TeamListProps = {
  target: VideoRef;
  stage: Stage;
  /** How full the ring of the agent at work is. */
  ring: number;
};

/** The four agents in the order they work, and how far each one is. */
export function TeamList({ target, stage, ring }: TeamListProps) {
  const text = useText();
  const current = stage === "saving" ? AGENTS.length : AGENTS.indexOf(stage);
  return (
    <ol aria-label={text.run.agents} className="-mt-4 divide-y divide-line sm:-mt-5">
      {AGENTS.map((agent, index) => {
        const isDone = index < current || (index === current && ring === 1);
        const isWorking = index === current && !isDone;
        const { name, ...words } = text.run.agent(agent, target);
        return (
          <li key={agent} data-testid={`agent-${agent}`} className="flex items-center gap-3.5 py-3.5 sm:gap-6 sm:py-4.5">
            <span className="size-13 shrink-0 sm:size-17">
              <Ring value={isDone ? 1 : isWorking ? ring : 0} tone={isDone ? "done" : "page"}>
                <Robot agent={agent} />
              </Ring>
            </span>
            <span className="min-w-0">
              <span className="block text-lg leading-tight font-semibold sm:text-[1.375rem]">{name}</span>
              <span className="text-[0.95rem] text-muted sm:text-lg">{isDone ? words.done : isWorking ? words.working : words.next}</span>
            </span>
            <span className={`ms-auto sm:text-lg ${isWorking ? "font-bold text-accent" : "text-muted"}`}>
              {isDone ? text.run.states.done : isWorking ? text.run.states.working : text.run.states.next}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
