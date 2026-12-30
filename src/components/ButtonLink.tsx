import type { ComponentProps } from "react";
import { buttonLook, type ButtonLook } from "./button-look";

/** A link that does what a button would, such as a download. */
export function ButtonLink({ look, size, ...link }: Omit<ComponentProps<"a">, "className"> & ButtonLook) {
  return <a {...link} className={buttonLook({ look, size })} />;
}
