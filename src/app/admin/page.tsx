import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestList } from "@/components/access/GuestList";
import { InviteForm } from "@/components/access/InviteForm";
import { LoginForm } from "@/components/access/LoginForm";
import { Screen } from "@/components/ui/Screen";
import { Section } from "@/components/ui/Section";
import { currentViewer, guests, settings } from "@/server/services";
import { currentText } from "@/server/text";

export async function generateMetadata(): Promise<Metadata> {
  const { admin } = await currentText();
  return { title: admin.title, robots: { index: false } };
}

export default async function AdminPage() {
  const viewer = await currentViewer();
  if (!settings().access) notFound();
  const { admin } = await currentText();
  const isOwner = viewer.kind === "owner";
  return (
    <Screen title={admin.title} note={isOwner && admin.note}>
      {isOwner ? (
        <>
          <InviteForm />
          <div className="mt-12">
            <Section title={admin.whoHasAccess}>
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
