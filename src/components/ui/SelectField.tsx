import type { ComponentProps } from "react";
import { Chevron } from "./Chevron";
import { fieldLook } from "./field-look";

type SelectFieldProps = Omit<ComponentProps<"select">, "className"> & { label: string };

export function SelectField({ label, ...select }: SelectFieldProps) {
  return (
    <label className="block min-w-0">
      <span className="font-semibold">{label}</span>
      <span className="relative block">
        <select {...select} className={`${fieldLook} appearance-none truncate pe-11`} />
        <Chevron className="pointer-events-none absolute inset-y-0 end-4 my-auto" />
      </span>
    </label>
  );
}
