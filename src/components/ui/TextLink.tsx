import Link from "next/link";
import type { ComponentProps } from "react";
import { textLook, type TextLook } from "./text-look";

export function TextLink({ look, ...link }: Omit<ComponentProps<typeof Link>, "className"> & TextLook) {
  return <Link {...link} className={textLook({ look })} />;
}
