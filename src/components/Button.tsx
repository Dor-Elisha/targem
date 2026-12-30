import type { ComponentProps } from "react";
import { buttonLook, type ButtonLook } from "./button-look";

export function Button({ look, size, ...button }: Omit<ComponentProps<"button">, "className"> & ButtonLook) {
  return <button {...button} className={`${buttonLook({ look, size })} disabled:cursor-not-allowed disabled:opacity-55`} />;
}
