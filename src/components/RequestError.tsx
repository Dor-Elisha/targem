import Link from "next/link";
import type { PostResult } from "@/lib/post-run";

type RequestErrorProps = { failure: Extract<PostResult, { ok: false }> | null };

export function RequestError({ failure }: RequestErrorProps) {
  return (
    <div role="alert" className="text-bad">
      {failure && (
        <p className="mt-3">
          {failure.error}.{" "}
          {failure.activeId && (
            <Link href={`/runs/${failure.activeId}`} className="underline">
              Open the active run
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
