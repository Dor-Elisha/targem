"use client";

import { useEffect, useState } from "react";
import { useText } from "@/components/text/TextProvider";
import { Button } from "./Button";
import { TextField } from "./TextField";

const MESSAGE_MS = 2500;

type Result = { message: string; at: number };

/** A text to copy, as many times as needed. It can still be selected by hand where the clipboard is not available. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const { copy: copyText } = useText();
  const [result, setResult] = useState<Result | null>(null);

  // Every click is a new result, so the message stays its full time after the last one.
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [result]);

  const say = (message: string) => setResult({ message, at: Date.now() });

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      say(copyText.copied);
    } catch {
      say(copyText.failed);
    }
  }

  return (
    <div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 grow">
          <TextField dir="ltr" label={label} value={value} readOnly onFocus={(event) => event.target.select()} />
        </div>
        <Button type="button" look="quiet" size="field" onClick={copy}>
          {copyText.button}
        </Button>
      </div>
      <p role="status" className="mt-1 min-h-6 text-end font-medium text-accent">
        {result && (
          <span key={result.at} className="inline-block motion-safe:animate-arrive">
            {result.message}
          </span>
        )}
      </p>
    </div>
  );
}
