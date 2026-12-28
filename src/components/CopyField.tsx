"use client";

import { useState } from "react";
import { TextField } from "./TextField";

/** An address to copy. It can still be selected by hand where the clipboard is not available. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 grow">
        <TextField label={label} value={value} readOnly onFocus={(event) => event.target.select()} />
      </div>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(value), () => setCopied(null))}
        className="min-h-11 shrink-0 rounded-md border border-line bg-surface px-4 font-medium text-accent"
      >
        <span role="status">{copied === value ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
