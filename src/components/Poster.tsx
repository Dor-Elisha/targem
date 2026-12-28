import Image from "next/image";

/** Decorative: the name of the series always stands beside it. */
export function Poster({ src }: { src: string | null }) {
  return (
    <span className="relative block h-15 w-10 shrink-0 overflow-hidden rounded-sm bg-line">
      {src && <Image src={src} alt="" fill unoptimized referrerPolicy="no-referrer" className="object-cover" />}
    </span>
  );
}
