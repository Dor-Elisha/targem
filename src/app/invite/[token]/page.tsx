import type { Metadata } from "next";
import { AcceptInvite } from "@/components/access/AcceptInvite";
import { ContactLink } from "@/components/access/ContactLink";
import { Screen } from "@/components/ui/Screen";
import { OWNER_FIRST_NAME, OWNER_NAME } from "@/lib/contact";
import { countEpisodes } from "@/lib/invites";
import { guests, settings } from "@/server/services";

// The address is the invite itself, so it must not reach search engines or other sites.
export const metadata: Metadata = { title: "Invite", robots: { index: false }, referrer: "no-referrer" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const guest = settings().access && (await guests().find(token));
  if (!guest) {
    return (
      <Screen title="This link no longer works">
        <p className="text-lg text-muted">
          For a new one, contact {OWNER_NAME} at <ContactLink />.
        </p>
      </Screen>
    );
  }
  return (
    <Screen title={`${OWNER_FIRST_NAME} invited you to translate ${countEpisodes(guest.episodes)}`}>
      <p className="text-lg text-muted">
        Choose an episode of any series and get Hebrew subtitles, as a file or in Stremio. This browser will remember you.
      </p>
      <AcceptInvite token={token} />
    </Screen>
  );
}
