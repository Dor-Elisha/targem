import type { ComponentProps } from "react";

type TextFieldProps = Omit<ComponentProps<"input">, "className"> & { label: string };

export function TextField({ label, ...input }: TextFieldProps) {
  return (
    <label className="block min-w-0">
      <span className="font-medium">{label}</span>
      <input {...input} className="mt-2 block min-h-11 w-full rounded-md border border-line bg-surface px-3" />
    </label>
  );
}
