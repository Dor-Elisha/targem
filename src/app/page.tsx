import Link from "next/link";
import { connection } from "next/server";
import { AccessPanel } from "@/components/access/AccessPanel";
import { ContactLink } from "@/components/access/ContactLink";
import { KeyPanel } from "@/components/access/KeyPanel";
import { RunList } from "@/components/run/RunList";
import { DemoOffer } from "@/components/search/DemoOffer";
import { StartScreen } from "@/components/search/StartScreen";
import { countEpisodes } from "@/lib/invites";
import { commandFor } from "@/server/command-line";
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
  const manageAccess = viewer.kind === "owner" && isHosted && (
    <Link href="/admin" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline sm:text-lg">
      Manage access
    </Link>
  );
  return (
    <StartScreen canTranslate={left !== 0 && !needsKey} action={manageAccess}>
      {viewer.kind === "guest" && left !== null && (
        <p className="text-lg font-semibold">
          {left} of {countEpisodes(viewer.guest.episodes)} left
        </p>
      )}
      {left === 0 && (
        <AccessPanel title="You have used all your episodes" reason="Your subtitles stay here, and you can still download them." />
      )}
      {viewer.kind === "visitor" && viewer.hadInvite && (
        <AccessPanel title="Your invite no longer works" reason="You are back in the demo." />
      )}
      {needsKey && <KeyPanel companies={Object.values(COMPANIES)} command={`${commandFor(process.cwd(), process.platform)} open settings`} />}
      {demo ? <DemoOffer {...demo} /> : <RunList runs={await runs.list()} />}
      {viewer.kind === "visitor" && !viewer.hadInvite && (
        <p className="text-muted sm:text-lg">
          Other episodes need access. <ContactLink>Request access</ContactLink>
        </p>
      )}
      {ownModel && <p className="text-sm text-muted">Translating with {ownModel}.</p>}
    </StartScreen>
  );
}
