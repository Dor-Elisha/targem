import { Ring } from "@/components/Ring";
import { Robot } from "@/components/Robot";
import { AGENTS, type Agent } from "@/lib/stage";

type AgentPictureProps = {
  agent: Agent;
  ring: number;
  /** Stopped before it finished. */
  isOff?: boolean;
};

/** The agent at work, large, with its ring. */
export function AgentPicture({ agent, ring, isOff = false }: AgentPictureProps) {
  return (
    <div className="size-36.5 shrink-0 sm:size-62.5">
      <Ring key={agent} value={ring} tone={isOff ? "trouble" : "band"}>
        <span className={`block size-full motion-reduce:animate-none ${isOff ? "" : "animate-arrive"}`}>
          <span className={`block size-full motion-reduce:animate-none ${isOff ? "" : "animate-hover"}`}>
            <Robot agent={agent} isOff={isOff} />
          </span>
        </span>
      </Ring>
    </div>
  );
}

/** All four agents with closed rings, when the work is done. */
export function TeamPicture() {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 sm:gap-3">
      {AGENTS.map((agent) => (
        <span key={agent} className="size-17 sm:size-29.5">
          <Ring value={1} tone="band">
            <Robot agent={agent} />
          </Ring>
        </span>
      ))}
    </div>
  );
}
