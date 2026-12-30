"use client";

import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { LANGUAGE_COOKIE, type Language } from "@/text/language";
import { useLanguage, useText } from "./TextProvider";

const YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Each language is also called by its own name, for whoever cannot read the other one. */
const options: { language: Language; short: string; name: string }[] = [
  { language: "en", short: "EN", name: "English" },
  { language: "he", short: "HE", name: "עברית" },
];

function store(language: Language) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=${YEAR_SECONDS}; samesite=lax${secure}`;
}

/** Switches the website between its languages. What was chosen or typed on the page stays, and so does the switch itself. */
export function LanguageSwitch() {
  const router = useRouter();
  const text = useText();
  // The thumb moves at once, and the texts follow when the server has answered.
  const [current, setCurrent] = useOptimistic(useLanguage());

  function choose(language: Language) {
    if (language === current) return;
    store(language);
    startTransition(() => {
      setCurrent(language);
      router.refresh();
    });
  }

  // On a phone only the drawing is smaller. The buttons keep their full height for a finger.
  return (
    <div role="group" aria-label={text.language} dir="ltr" className="relative flex shrink-0 text-xs font-semibold sm:text-sm">
      <span aria-hidden className="absolute inset-x-0 inset-y-2.5 rounded-full sm:inset-y-1.5 bg-band-line" />
      <span
        aria-hidden
        className={`absolute inset-y-3 left-0.5 w-[calc(50%-0.125rem)] rounded-full bg-white transition-transform duration-200 ease-out motion-reduce:transition-none sm:inset-y-2.5 sm:left-1 sm:w-[calc(50%-0.25rem)] ${current === "he" ? "translate-x-full" : ""}`}
      />
      {options.map(({ language, short, name }) => (
        <button
          key={language}
          type="button"
          aria-pressed={language === current}
          onClick={() => choose(language)}
          className={`relative min-h-11 w-8 rounded-full sm:w-11 transition-colors duration-200 motion-reduce:transition-none ${language === current ? "text-ink" : "text-band-text hover:text-white"}`}
        >
          {short}
          <span lang={language} className="sr-only">
            {" "}
            {name}
          </span>
        </button>
      ))}
    </div>
  );
}
