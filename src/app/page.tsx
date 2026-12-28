import { connection } from "next/server";
import { AccessPanel } from "@/components/AccessPanel";
import { RunList } from "@/components/RunList";
import { StartForm } from "@/components/StartForm";
import { episodeName } from "@/engine/episode";
import { demoRun, runManager } from "@/server/services";

export default async function HomePage() {
  await connection();
  const runs = await runManager().list();
  const demo = demoRun();
  return (
    <>
      <h1 className="text-3xl font-semibold">Translate an episode to Hebrew</h1>
      <p className="mt-2 text-muted">
        {demo
          ? `This is a demo. It replays a real translation of ${episodeName(demo)} in about 40 seconds instead of 4 minutes. Nothing new is translated or uploaded.`
          : "Search for a series and choose an episode. The subtitles appear in Stremio when the run ends."}
      </p>
      <StartForm shortcut={demo && { label: episodeName(demo), series: demo.series }} />
      <RunList runs={runs} />
      {demo && <AccessPanel />}
    </>
  );
}
