import type { ComponentProps } from "react";

type ButtonLinkProps = Omit<ComponentProps<"a">, "className"> & { look?: "main" | "quiet" };

const looks = {
  main: "bg-accent text-on-accent",
  quiet: "border border-line bg-surface text-accent",
};

/** A link that does what a button would, such as a download. */
export function ButtonLink({ look = "main", ...link }: ButtonLinkProps) {
  return <a {...link} className={`inline-flex min-h-11 items-center rounded-md px-5 font-medium ${looks[look]}`} />;
}
