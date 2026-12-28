"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_CAP_USD } from "@/lib/cap";
import { Button } from "./Button";
import { RequestError } from "./RequestError";
import { usePostRun } from "./use-post-run";

export function StartForm() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const { send, isPending, failure } = usePostRun((id) => router.push(`/runs/${id}`));

  return (
    <form
      className="mt-8"
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/runs", { input, capUsd: DEFAULT_CAP_USD });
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
      <RequestError failure={failure} />
    </form>
  );
}
