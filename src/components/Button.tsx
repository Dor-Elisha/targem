import type { ComponentProps } from "react";

export function Button(props: Omit<ComponentProps<"button">, "className">) {
  return (
    <button
      {...props}
      className="min-h-11 rounded-md bg-accent px-5 font-medium text-on-accent disabled:cursor-progress disabled:opacity-60"
    />
  );
}
