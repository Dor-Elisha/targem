import type { Metadata } from "next";
import { AcceptInvite } from "@/components/access/AcceptInvite";
import { ContactLink } from "@/components/access/ContactLink";
import { Screen } from "@/components/ui/Screen";
import { OWNER_FIRST_NAME, OWNER_NAME } from "@/lib/contact";
import { guests, settings } from "@/server/services";
import { currentText } from "@/server/text";

// The address is the invite itself, so it must not reach search engines or other sites.
export async function generateMetadata(): Promise<Metadata> {
  const { invite } = await currentText();
  return { title: invite.tab, robots: { index: false }, referrer: "no-referrer" };
}

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const { invite } = await currentText();
  const guest = settings().access && (await guests().find(token));
  if (!guest) {
    return (
      <Screen title={invite.ended}>
        <p className="text-lg text-muted">
          {invite.askForNew(OWNER_NAME)} <ContactLink />.
        </p>
      </Screen>
    );
  }
  return (
    <Screen title={invite.title(OWNER_FIRST_NAME, guest.episodes)}>
      <p className="text-lg text-muted">{invite.text}</p>
      <AcceptInvite token={token} />
    </Screen>
  );
}
