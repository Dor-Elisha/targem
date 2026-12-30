import Link from "next/link";
import type { Failure } from "@/lib/send-json";

export function RequestError({ failure }: { failure: Failure | null }) {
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
