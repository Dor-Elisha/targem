import type { ComponentProps } from "react";
import { fieldLook } from "./field-look";

type TextFieldProps = Omit<ComponentProps<"input">, "className"> & { label: string };

export function TextField({ label, ...input }: TextFieldProps) {
  return (
    <label className="block min-w-0">
      <span className="font-semibold">{label}</span>
      <input {...input} className={fieldLook} />
    </label>
  );
}
