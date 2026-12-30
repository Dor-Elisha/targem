import type { ComponentProps } from "react";
import { textLook, type TextLook } from "./text-look";

/** A button that looks like a link, for an action beside the main one. */
export function TextButton({ look, ...button }: Omit<ComponentProps<"button">, "className" | "type"> & TextLook) {
  return <button {...button} type="button" className={textLook({ look })} />;
}
