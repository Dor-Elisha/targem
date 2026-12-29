import { Panel } from "./Panel";

/** Shown on a person's own computer until there is a key to translate with. */
export function KeyPanel({ companies }: { companies: { name: string; keyName: string }[] }) {
  return (
    <Panel title="Add your API key to translate">
      <p className="mt-2 text-muted">
        Copy <code>.env.example</code> to <code>.env.local</code>, fill in one of these with your own key, and restart the app. The
        finished subtitles stay on this computer.
      </p>
      <ul className="mt-2 list-disc ps-5 text-muted">
        {companies.map(({ name, keyName }) => (
          <li key={keyName}>
            {name}: <code>{keyName}</code>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
