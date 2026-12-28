import type { ComponentProps } from "react";

type SelectFieldProps = Omit<ComponentProps<"select">, "className"> & { label: string };

export function SelectField({ label, ...select }: SelectFieldProps) {
  return (
    <label className="block min-w-0">
      <span className="font-medium">{label}</span>
      <select {...select} className="mt-2 block min-h-11 w-full rounded-md border border-line bg-surface px-3" />
    </label>
  );
}
