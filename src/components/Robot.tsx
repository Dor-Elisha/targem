import { useId, type ReactNode } from "react";
import type { Agent } from "@/lib/stage";

/** What each agent shows on its visor: searching eyes, sound bars, two alphabets, a check mark. */
const signs: Record<Agent, ReactNode> = {
  locate: (
    <>
      <circle cx="92" cy="113" r="17" fill="none" strokeWidth="6" />
      <circle cx="148" cy="113" r="17" fill="none" strokeWidth="6" />
      <circle cx="92" cy="113" r="5" stroke="none" />
      <circle cx="148" cy="113" r="5" stroke="none" />
    </>
  ),
  analyze: <path d="M78 106v14M92 97v32M106 103v20M134 103v20M148 97v32M162 106v14" strokeWidth="7" />,
  translate: (
    <g stroke="none" fontSize="46" fontWeight="600" textAnchor="middle" className="font-subtitle">
      <text x="92" y="129">
        A
      </text>
      <text x="148" y="129">
        א
      </text>
    </g>
  ),
  review: <path d="M92 103v20M134 114l10 10 20-22" fill="none" strokeWidth="8" />,
};

/** The face of one agent. Decorative: its name or its work always stands beside it. */
export function Robot({ agent, isOff = false }: { agent: Agent; isOff?: boolean }) {
  const id = useId();
  const sign = isOff ? "#5f6873" : "#8cebdc";
  return (
    <svg viewBox="10 14 220 212" aria-hidden="true" className="size-full overflow-visible">
      <defs>
        <linearGradient id={`${id}head`} x1=".3" x2=".6" y1="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".55" stopColor="#edf0f3" />
          <stop offset="1" stopColor="#b9c1cb" />
        </linearGradient>
        <linearGradient id={`${id}visor`} x1="0" x2=".4" y1="0" y2="1">
          <stop stopColor="#2b313b" />
          <stop offset=".5" stopColor="#11151b" />
          <stop offset="1" stopColor="#090b0f" />
        </linearGradient>
      </defs>
      <path d="M92 190h56l8 20a6 6 0 0 1-6 6H90a6 6 0 0 1-6-6z" fill="#b9c1cb" />
      <rect x="18" y="90" width="24" height="50" rx="12" fill="#b9c1cb" />
      <rect x="198" y="90" width="24" height="50" rx="12" fill="#b9c1cb" />
      <path d="M120 28c62 0 88 22 88 84s-26 86-88 86-88-24-88-86 26-84 88-84z" fill={`url(#${id}head)`} />
      <rect x="50" y="68" width="140" height="90" rx="43" fill={`url(#${id}visor)`} />
      <path d="M93 71h54c18 0 32 8 38 22-40-12-92-10-130 4 5-16 20-26 38-26z" fill="#fff" opacity=".09" />
      <g fill={sign} stroke={sign} strokeLinecap="round" strokeLinejoin="round">
        {signs[agent]}
      </g>
    </svg>
  );
}
