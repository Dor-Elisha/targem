import { CONTACT_EMAIL, CONTACT_LINK } from "@/lib/contact";

/** Opens a mail to the owner. Shows the address unless there are other words for it. */
export function ContactLink({ children = CONTACT_EMAIL }: { children?: string }) {
  return (
    <a href={CONTACT_LINK} className="font-medium break-words text-accent underline underline-offset-4">
      {children}
    </a>
  );
}
