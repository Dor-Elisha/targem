"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useText } from "@/components/text/TextProvider";

const LINE_MS = 3_500;

type SubtitlePlayerProps = {
  /** The Hebrew lines, shown one after the other. */
  lines: string[][];
  /** Blurred behind the lines. */
  poster: string;
};

/** A small screen with translated lines, as they look in a player. With reduced motion they are all there at once. */
export function SubtitlePlayer({ lines, poster }: SubtitlePlayerProps) {
  const text = useText();
  const [shown, setShown] = useState(0);
  const { length } = lines;
  useEffect(() => {
    const timer = setInterval(() => setShown((index) => (index + 1) % length), LINE_MS);
    return () => clearInterval(timer);
  }, [length]);

  return (
    <div
      role="group"
      aria-label={text.ready.translatedLines}
      className="relative grid aspect-video w-full content-end overflow-hidden rounded-xl bg-black motion-reduce:aspect-auto"
    >
      <Image src={poster} alt="" fill unoptimized referrerPolicy="no-referrer" className="scale-125 object-cover object-[center_25%] blur-lg brightness-60" />
      <div className="relative grid gap-4 px-3 pt-6 pb-[6%]">
        {lines.map((line, index) => (
          <p
            key={index}
            lang="he"
            dir="rtl"
            className={`self-end text-center font-subtitle text-xl leading-tight font-semibold whitespace-pre-line text-white transition-opacity duration-400 [text-shadow:0_0_5px_#000,0_2px_4px_#000] motion-safe:col-start-1 motion-safe:row-start-1 motion-reduce:opacity-100 sm:text-2xl ${index === shown ? "" : "opacity-0"}`}
          >
            {line.join("\n")}
          </p>
        ))}
      </div>
    </div>
  );
}
