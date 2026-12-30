import type { ReactNode } from "react";

const tones = {
  band: { line: "stroke-teal", rest: "stroke-band-line", width: 3.6 },
  page: { line: "stroke-teal-deep", rest: "stroke-line", width: 6 },
  done: { line: "stroke-ink", rest: "stroke-line", width: 6 },
  trouble: { line: "stroke-trouble", rest: "stroke-band-line", width: 3.6 },
};

type RingProps = {
  /** From 0 to 1. */
  value: number;
  tone: keyof typeof tones;
  children: ReactNode;
};

/** A ring that fills around its content, and takes the size it is given. Decorative: the text beside it says the same. */
export function Ring({ value, tone, children }: RingProps) {
  const { line, rest, width } = tones[tone];
  const radius = 50 - width / 2;
  return (
    <span className="relative grid size-full place-items-center">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 -rotate-90" fill="none" strokeWidth={width}>
        <circle cx="50" cy="50" r={radius} className={rest} />
        <circle
          cx="50"
          cy="50"
          r={radius}
          pathLength="1"
          strokeDasharray="1 2"
          strokeDashoffset={(1 - value).toFixed(3)}
          strokeLinecap="round"
          className={`${line} transition-[stroke-dashoffset] duration-500 ease-linear motion-reduce:transition-none ${value === 0 ? "opacity-0" : ""}`}
        />
      </svg>
      <span className="size-[62%]">{children}</span>
    </span>
  );
}
