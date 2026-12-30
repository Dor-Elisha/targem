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
        className="min-h-14 shrink-0 rounded-[10px] border-[1.5px] border-ink px-5 font-semibold hover:bg-tint"
      >
        <span role="status">{copied === value ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
