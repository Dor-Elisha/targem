const CONTACT_EMAIL = "dorelisha21@gmail.com";

/** Shown while real translation is locked. The server refuses it too. */
export function AccessPanel() {
  return (
    <section aria-labelledby="access" className="mt-12 rounded-md border border-line bg-surface p-4 sm:p-5">
      <h2 id="access" className="text-xl font-semibold">
        Want to use it for real?
      </h2>
      <p className="mt-2 text-muted">
        Translating other episodes is locked. For access, contact Dor Elisha at{" "}
        <a href={`mailto:${CONTACT_EMAIL}?subject=Targem`} className="break-words text-accent underline underline-offset-4">
          {CONTACT_EMAIL}
        </a>
        .
      </p>
      <button
        type="button"
        disabled
        className="mt-4 flex min-h-11 cursor-not-allowed items-center gap-2 rounded-md border border-line px-5 font-medium text-muted"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="7" width="10" height="7" rx="1.5" />
          <path d="M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7" />
        </svg>
        Use real scenario
      </button>
    </section>
  );
}
