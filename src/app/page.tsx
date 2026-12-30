import { connection } from "next/server";
import { AccessPanel } from "@/components/access/AccessPanel";
import { ContactLink } from "@/components/access/ContactLink";
import { KeyPanel } from "@/components/access/KeyPanel";
import { RunList } from "@/components/run/RunList";
import { DemoOffer } from "@/components/search/DemoOffer";
import { StartScreen } from "@/components/search/StartScreen";
import { TextLink } from "@/components/ui/TextLink";
import { commandFor } from "@/server/command-line";
import { COMPANIES } from "@/server/model-choice";
import { currentViewer, servicesFor, settings } from "@/server/services";
import { isKeyMissing, modelFor } from "@/server/settings";
import { currentText } from "@/server/text";

export default async function HomePage() {
  await connection();
  const viewer = await currentViewer();
  const text = await currentText();
  const { runs, movies, demo } = servicesFor(viewer);
  const isHosted = settings().access !== null;
  const needsKey = isKeyMissing(settings());
  const ownModel = settings().mode === "live" && !isHosted ? modelFor(settings())?.model : undefined;
  const left = viewer.kind === "guest" ? Math.max(0, viewer.guest.episodes - viewer.guest.used) : null;
  const manageAccess = viewer.kind === "owner" && isHosted && (
    <TextLink href="/admin" look="plain">
      {text.home.manageAccess}
    </TextLink>
  );
  return (
    <StartScreen canTranslate={left !== 0 && !needsKey} hasMovies={movies !== null} action={manageAccess}>
      {viewer.kind === "guest" && left !== null && (
        <p className="text-lg font-semibold">
          {text.home.episodesLeft(left, viewer.guest.episodes)}
        </p>
      )}
      {left === 0 && (
        <AccessPanel title={text.home.noneLeft} reason={text.home.noneLeftReason} />
      )}
      {viewer.kind === "visitor" && viewer.hadInvite && (
        <AccessPanel title={text.home.inviteEnded} reason={text.home.inviteEndedReason} />
      )}
      {needsKey && <KeyPanel companies={Object.values(COMPANIES)} command={`${commandFor(process.cwd(), process.platform)} open settings`} />}
      {demo ? <DemoOffer {...demo} /> : <RunList runs={await runs.list()} />}
      {viewer.kind === "visitor" && !viewer.hadInvite && (
        <p className="text-muted sm:text-lg">
          {text.othersNeedAccess} <ContactLink>{text.requestAccess}</ContactLink>
        </p>
      )}
      {ownModel && <p className="text-sm text-muted">{text.home.translatingWith(ownModel)}</p>}
    </StartScreen>
  );
}
