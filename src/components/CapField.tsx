import { MAX_CAP_USD, MIN_CAP_USD } from "@/lib/cap";

type CapFieldProps = { value: string; onChange: (value: string) => void };

export function CapField({ value, onChange }: CapFieldProps) {
  return (
    <label className="flex items-center gap-2">
      <span>Cost cap in $</span>
      <input
        type="number"
        required
        min={MIN_CAP_USD}
        max={MAX_CAP_USD}
        step="0.5"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-20 rounded-md border border-line bg-surface px-3"
      />
    </label>
  );
}
