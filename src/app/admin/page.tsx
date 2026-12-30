import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestList } from "@/components/access/GuestList";
import { InviteForm } from "@/components/access/InviteForm";
import { LoginForm } from "@/components/access/LoginForm";
import { Screen } from "@/components/ui/Screen";
import { Section } from "@/components/ui/Section";
import { currentViewer, guests, settings } from "@/server/services";

export const metadata: Metadata = { title: "Access", robots: { index: false } };

export default async function AdminPage() {
  const viewer = await currentViewer();
  if (!settings().access) notFound();
  const isOwner = viewer.kind === "owner";
  return (
    <Screen title="Access" note={isOwner && "Create a link for someone who may translate real episodes."}>
      {isOwner ? (
        <>
          <InviteForm />
          <div className="mt-12">
            <Section title="Who has access">
              <GuestList guests={await guests().list()} />
            </Section>
          </div>
        </>
      ) : (
        <LoginForm />
      )}
    </Screen>
  );
}
