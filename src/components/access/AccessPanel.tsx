import { Panel } from "@/components/ui/Panel";
import { OWNER_NAME } from "@/lib/contact";
import { ContactLink } from "./ContactLink";

/** Says why real translation is closed and whom to ask. The server refuses it too. */
export function AccessPanel({ title, reason }: { title: string; reason: string }) {
  return (
    <Panel title={title}>
      <p className="mt-2 text-muted sm:text-lg">
        {reason} For access, contact {OWNER_NAME} at <ContactLink />.
      </p>
    </Panel>
  );
}
