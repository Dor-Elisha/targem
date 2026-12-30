import { Section } from "@/components/ui/Section";
import { OWNER_NAME } from "@/lib/contact";
import { currentText } from "@/server/text";
import { ContactLink } from "./ContactLink";

/** Says why real translation is closed and whom to ask. The server refuses it too. */
export async function AccessPanel({ title, reason }: { title: string; reason: string }) {
  const { home } = await currentText();
  return (
    <Section title={title}>
      <p className="mt-2 text-muted sm:text-lg">
        {reason} {home.askOwner(OWNER_NAME)} <ContactLink />.
      </p>
    </Section>
  );
}
