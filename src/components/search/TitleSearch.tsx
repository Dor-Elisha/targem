"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { useText } from "@/components/text/TextProvider";
import { Poster } from "@/components/ui/Poster";
import type { Suggestion } from "@/lib/movies";
import { useSuggestions } from "./use-suggestions";

type TitleSearchProps = {
  /** Whether movies are part of the search. */
  hasMovies: boolean;
  onChoose: (chosen: Suggestion) => void;
};

/** A text field that suggests titles while typing. Follows the ARIA combobox pattern. */
export function TitleSearch({ hasMovies, onChoose }: TitleSearchProps) {
  const { search } = useText();
  const { label, placeholder, nothing } = hasMovies ? search.both : search.series;
  const id = useId();
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { items, message } = useSuggestions(text, nothing);

  const isListShown = isOpen && items.length > 0;
  const activeIndex = Math.min(active, items.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  function moveTo(index: number) {
    const next = (index + items.length) % items.length;
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(event: KeyboardEvent) {
    // While an input method is composing, its keys belong to it.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") return setIsOpen(false);
    const isArrow = event.key === "ArrowDown" || event.key === "ArrowUp";
    if (!isArrow && event.key !== "Enter") return;
    event.preventDefault();
    if (isArrow && !isListShown) return setIsOpen(true);
    if (isArrow) return moveTo(activeIndex + (event.key === "ArrowDown" ? 1 : -1));
    const chosen = items[activeIndex];
    if (isListShown && chosen) onChoose(chosen);
  }

  return (
    <div className="text-start">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={isListShown}
          aria-controls={`${id}-list`}
          aria-activedescendant={isListShown ? optionId(activeIndex) : undefined}
          // Names are typed in English also where the page reads from the right.
          dir={text ? "auto" : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setIsOpen(true);
            setActive(0);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={onKeyDown}
          className="min-h-14.5 w-full rounded-xl bg-canvas px-4.5 text-lg text-ink outline-teal placeholder:text-muted sm:min-h-18 sm:px-6 sm:text-[1.4rem]"
        />
        {isListShown && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            // Keeps the focus in the field, so that a click is not lost to its blur.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 top-full z-10 mt-2 max-h-96 overflow-y-auto rounded-xl border border-line bg-canvas py-1.5 text-ink shadow-[0_18px_40px_-12px_rgb(12_26_53/0.35)]"
          >
            {items.map((title, index) => (
              <li
                key={`${title.kind}-${title.imdb}`}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                onClick={() => onChoose(title)}
                onPointerMove={() => setActive(index)}
                className="flex cursor-pointer items-center gap-4 px-3.5 py-2 text-lg aria-selected:bg-tint sm:px-5"
              >
                <Poster src={title.poster} />
                <span className="min-w-0 font-medium break-words">
                  <bdi>{title.name}</bdi>
                </span>{" "}
                <span className="ms-auto shrink-0 text-base text-muted tabular-nums">{[title.kind && search.kinds[title.kind], title.year].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
        <div role="status" className="absolute inset-x-0 top-full z-10 mt-2">
          {isOpen && message && (
            <p className="rounded-xl border border-line bg-canvas px-4.5 py-4 text-lg text-muted shadow-[0_18px_40px_-12px_rgb(12_26_53/0.35)] sm:px-6">
              {message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
