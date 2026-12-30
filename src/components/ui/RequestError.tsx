"use client";

import Link from "next/link";
import { useText } from "@/components/text/TextProvider";
import type { Failure } from "@/lib/failure";

export function RequestError({ failure }: { failure: Failure | null }) {
  const text = useText();
  return (
    <div role="alert" className="text-bad">
      {failure && (
        <p className="mt-3">
          {text.failure(failure)}.{" "}
          {failure.activeId && (
            <Link href={`/runs/${failure.activeId}`} className="underline">
              {text.openActiveRun}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
