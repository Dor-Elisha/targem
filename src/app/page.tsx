import { connection } from "next/server";
import { RunList } from "@/components/RunList";
import { StartForm } from "@/components/StartForm";
import { runManager } from "@/server/services";

export default async function HomePage() {
  await connection();
  const runs = await runManager().list();
  return (
    <>
      <h1 className="text-3xl font-semibold">Translate an episode to Hebrew</h1>
      <p className="mt-2 text-muted">
        Search for a series and choose an episode. The subtitles appear in Stremio when the run ends.
      </p>
      <StartForm />
      <RunList runs={runs} />
    </>
  );
}
