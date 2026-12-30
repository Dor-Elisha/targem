import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageSwitch } from "@/components/text/LanguageSwitch";

type ScreenProps = {
  /** The heading of the page. */
  title: string;
  /** Stands beside the title: a poster or robots. Without one the title is centred. */
  picture?: ReactNode;
  /** Under the title, still on the band. */
  note?: ReactNode;
  /** At the end of the row with the name of the app. */
  action?: ReactNode;
  children?: ReactNode;
};

/** A longer title, such as the full name of a series, is set smaller so that the band can keep its height. */
const LONG_TITLE = 36;

const column = "mx-auto w-full max-w-[50.5rem] px-6";

/** The frame of every page: a navy band that keeps its height from page to page, and one white column under it. */
export function Screen({ title, picture, note, action, children }: ScreenProps) {
  const heading = "font-bold tracking-[-0.035em] break-words rtl:tracking-[-0.01em]";
  return (
    <>
      {/* The row keeps its order in both languages, so the name of the app never moves. */}
      <header data-band className="flex h-16 items-center justify-between gap-4 bg-ink px-6 text-white sm:h-24 sm:px-16 rtl:flex-row-reverse">
        <Link href="/" className="inline-flex min-h-11 items-center text-2xl font-bold tracking-tight">
          Targem
        </Link>
        <div className="flex items-center gap-4 sm:gap-8 sm:text-lg rtl:flex-row-reverse">
          {action}
          <LanguageSwitch />
        </div>
      </header>
      <main>
        <div data-band className="flex min-h-50 bg-ink pb-7 text-white sm:min-h-76 sm:pb-10">
          {picture ? (
            <div className={`${column} flex items-center gap-5 sm:gap-11`}>
              {picture}
              <div className="min-w-0">
                <h1 className={`${heading} ${title.length > LONG_TITLE ? "text-xl leading-tight sm:text-[2rem]" : "text-[1.7rem] leading-[1.08] sm:text-[3.25rem]"}`}>{title}</h1>
                {note && <div className="mt-2 text-band-text sm:mt-3 sm:text-xl">{note}</div>}
              </div>
            </div>
          ) : (
            <div className={`${column} flex flex-col justify-center sm:text-center`}>
              <h1 className={`${heading} text-[2.1rem] leading-[1.08] sm:text-[3.5rem]`}>{title}</h1>
              {note && <div className="mt-5 text-band-text sm:mt-9 sm:text-xl">{note}</div>}
            </div>
          )}
        </div>
        <div className={`${column} pt-6 pb-16 sm:pt-9`}>{children}</div>
      </main>
    </>
  );
}
