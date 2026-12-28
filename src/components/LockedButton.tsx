export function LockedButton({ children }: { children: string }) {
  return (
    <button
      type="button"
      disabled
      className="mt-4 flex min-h-11 cursor-not-allowed items-center gap-2 rounded-md border border-line px-5 font-medium text-muted"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5">
        <rect x="3" y="7" width="10" height="7" rx="1.5" />
        <path d="M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7" />
      </svg>
      {children}
    </button>
  );
}
