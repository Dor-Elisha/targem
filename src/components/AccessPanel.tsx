import type { ReactNode } from "react";
import { OWNER_NAME } from "@/lib/contact";
import { ContactLink } from "./ContactLink";

/** Says why real translation is closed and whom to ask. The server refuses it too. */
export function AccessPanel({ title, reason, children }: { title: string; reason: string; children?: ReactNode }) {
  return (
    <section aria-labelledby="access" className="mt-12 rounded-md border border-line bg-surface p-4 sm:p-5">
      <h2 id="access" className="text-xl font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-muted">
        {reason} For access, contact {OWNER_NAME} at <ContactLink />.
      </p>
      {children}
    </section>
  );
}
