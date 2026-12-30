import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestList } from "@/components/access/GuestList";
import { InviteForm } from "@/components/access/InviteForm";
import { LoginForm } from "@/components/access/LoginForm";
import { Screen } from "@/components/ui/Screen";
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
          <section aria-labelledby="guests" className="mt-12">
            <h2 id="guests" className="text-xl font-semibold">
              Who has access
            </h2>
            <GuestList guests={await guests().list()} />
          </section>
        </>
      ) : (
        <LoginForm />
      )}
    </Screen>
  );
}
