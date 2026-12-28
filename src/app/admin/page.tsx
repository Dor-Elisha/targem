import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestList } from "@/components/GuestList";
import { InviteForm } from "@/components/InviteForm";
import { LoginForm } from "@/components/LoginForm";
import { currentViewer, guests, settings } from "@/server/services";

export const metadata: Metadata = { title: "Access", robots: { index: false } };

export default async function AdminPage() {
  const viewer = await currentViewer();
  if (!settings().access) notFound();
  const isOwner = viewer.kind === "owner";
  return (
    <>
      <h1 className="text-3xl font-semibold">Access</h1>
      {isOwner ? (
        <>
          <p className="mt-2 text-muted">Create a link for someone who may translate real episodes.</p>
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
    </>
  );
}
