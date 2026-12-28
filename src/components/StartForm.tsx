"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_CAP_USD } from "@/lib/cap";
import { Button } from "./Button";
import { CapField } from "./CapField";
import { RequestError } from "./RequestError";
import { usePostRun } from "./use-post-run";

export function StartForm() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [replace, setReplace] = useState(false);
  const [cap, setCap] = useState(String(DEFAULT_CAP_USD));
  const { send, isPending, failure } = usePostRun((id) => router.push(`/runs/${id}`));

  return (
    <form
      className="mt-8"
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/runs", { input, replace, capUsd: Number(cap) });
      }}
    >
      <label htmlFor="episode" className="font-medium">
        Episode
      </label>
      <div className="mt-2 flex flex-wrap gap-3">
        <input
          id="episode"
          autoFocus
          required
          autoComplete="off"
          placeholder="Series name S02E13"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          className="min-h-11 min-w-0 flex-1 basis-60 rounded-md border border-line bg-surface px-3"
        />
        <Button type="submit" disabled={isPending}>
          Translate
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-2">
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={replace}
            onChange={(event) => setReplace(event.target.checked)}
            className="size-4 accent-accent"
          />
          Replace the existing upload
        </label>
        <CapField value={cap} onChange={setCap} />
      </div>
      <RequestError failure={failure} />
    </form>
  );
}
