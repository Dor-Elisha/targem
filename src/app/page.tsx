import Link from "next/link";
import { connection } from "next/server";
import { AccessPanel } from "@/components/AccessPanel";
import { KeyPanel } from "@/components/KeyPanel";
import { LockedButton } from "@/components/LockedButton";
import { RunList } from "@/components/RunList";
import { StartForm } from "@/components/StartForm";
import { episodeName } from "@/engine/episode";
import { countEpisodes } from "@/lib/invites";
import { COMPANIES } from "@/server/model-choice";
import { currentViewer, servicesFor, settings } from "@/server/services";
import { isKeyMissing, modelFor } from "@/server/settings";

export default async function HomePage() {
  await connection();
  const viewer = await currentViewer();
  const { runs, demo } = servicesFor(viewer);
  const isHosted = settings().access !== null;
  const needsKey = isKeyMissing(settings());
  const ownModel = settings().mode === "live" && !isHosted ? modelFor(settings())?.model : undefined;
  const left = viewer.kind === "guest" ? Math.max(0, viewer.guest.episodes - viewer.guest.used) : null;
  return (
    <>
      <h1 className="text-3xl font-semibold">Translate an episode to Hebrew</h1>
      <p className="mt-2 text-muted">
        {demo
          ? `This is a demo. It replays a real translation of ${episodeName(demo)} in about 40 seconds instead of 4 minutes. Nothing new is translated or uploaded.`
          : `Search for a series and choose an episode. When the run ends, ${isHosted ? "the subtitles appear in Stremio" : "you can download the subtitles"}.`}
      </p>
      {viewer.kind === "guest" && left !== null && (
        <p className="mt-2 font-medium">
          {left} of {countEpisodes(viewer.guest.episodes)} left
        </p>
      )}
      {viewer.kind === "owner" && isHosted && (
        <p className="mt-2">
          <Link href="/admin" className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">
            Manage access
          </Link>
        </p>
      )}
      <StartForm shortcut={demo && { label: episodeName(demo), series: demo.series }} canTranslate={left !== 0 && !needsKey} />
      {ownModel && <p className="mt-3 text-sm text-muted">Translating with {ownModel}.</p>}
      {needsKey && <KeyPanel companies={Object.values(COMPANIES)} />}
      <RunList runs={await runs.list()} />
      {viewer.kind === "visitor" && !viewer.hadInvite && (
        <AccessPanel title="Want to use it for real?" reason="Translating other episodes is locked.">
          <LockedButton>Use real scenario</LockedButton>
        </AccessPanel>
      )}
      {viewer.kind === "visitor" && viewer.hadInvite && (
        <AccessPanel title="Your invite no longer works" reason="You are back in the demo." />
      )}
      {left === 0 && (
        <AccessPanel title="You have used all your episodes" reason="Your subtitles stay here, and you can still download them." />
      )}
    </>
  );
}
