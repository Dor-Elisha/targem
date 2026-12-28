"use client";

import { useId, useState, type KeyboardEvent } from "react";
import type { SeriesSuggestion } from "@/lib/series";
import { Poster } from "./Poster";
import { useSuggestions } from "./use-suggestions";

/** A text field that suggests series while typing. Follows the ARIA combobox pattern. */
export function SeriesSearch({ onChoose }: { onChoose: (series: SeriesSuggestion) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const { items, message } = useSuggestions(text);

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
    <div className="mt-8">
      <label htmlFor={id} className="font-medium">
        Series
      </label>
      <div className="relative mt-2">
        <input
          id={id}
          role="combobox"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          placeholder="Start typing a name"
          aria-autocomplete="list"
          aria-expanded={isListShown}
          aria-controls={`${id}-list`}
          aria-activedescendant={isListShown ? optionId(activeIndex) : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setIsOpen(true);
            setActive(0);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={onKeyDown}
          className="min-h-11 w-full rounded-md border border-line bg-surface px-3"
        />
        {isListShown && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label="Series"
            // Keeps the focus in the field, so that a click is not lost to its blur.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-96 overflow-y-auto rounded-md border border-line bg-surface py-1 shadow-lg"
          >
            {items.map((series, index) => (
              <li
                key={series.imdb}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                onClick={() => onChoose(series)}
                onPointerMove={() => setActive(index)}
                className="flex cursor-pointer items-center gap-3 px-3 py-1.5 aria-selected:bg-canvas"
              >
                <Poster src={series.poster} />
                <span className="min-w-0 font-medium break-words">{series.name}</span>{" "}
                <span className="ms-auto shrink-0 text-sm text-muted tabular-nums">{series.year}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p role="status" className="mt-2 min-h-6 text-sm text-muted">
        {isOpen && message}
      </p>
    </div>
  );
}
