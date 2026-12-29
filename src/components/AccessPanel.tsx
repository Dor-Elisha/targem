import type { ReactNode } from "react";
import { OWNER_NAME } from "@/lib/contact";
import { ContactLink } from "./ContactLink";
import { Panel } from "./Panel";

/** Says why real translation is closed and whom to ask. The server refuses it too. */
export function AccessPanel({ title, reason, children }: { title: string; reason: string; children?: ReactNode }) {
  return (
    <Panel title={title}>
      <p className="mt-2 text-muted">
        {reason} For access, contact {OWNER_NAME} at <ContactLink />.
      </p>
      {children}
    </Panel>
  );
}
