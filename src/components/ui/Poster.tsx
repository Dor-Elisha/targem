"use client";

import Image from "next/image";
import { useState } from "react";
import { largePoster } from "@/lib/poster";

const sizes = {
  small: "h-15 w-10 rounded-[5px]",
  large: "h-37 w-25 rounded-lg sm:h-62.5 sm:w-42.5 sm:rounded-[10px]",
};

/** Decorative: the name of the series always stands beside it. A missing picture leaves its place empty. */
export function Poster({ src, size = "small" }: { src: string | null; size?: keyof typeof sizes }) {
  const [missing, setMissing] = useState<string | null>(null);
  const isLarge = size === "large";
  const address = src && isLarge ? largePoster(src) : src;
  return (
    <span className={`relative block shrink-0 overflow-hidden ${isLarge ? "bg-band-line" : "bg-line"} ${sizes[size]}`}>
      {address && address !== missing && (
        <Image src={address} alt="" fill unoptimized referrerPolicy="no-referrer" onError={() => setMissing(address)} className="object-cover" />
      )}
    </span>
  );
}
