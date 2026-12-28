import { CONTACT_EMAIL } from "@/lib/contact";

export function ContactLink() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}?subject=Targem`} className="break-words text-accent underline underline-offset-4">
      {CONTACT_EMAIL}
    </a>
  );
}
