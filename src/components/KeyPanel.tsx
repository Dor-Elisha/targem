import { Panel } from "./Panel";

/** Shown on a person's own computer until there is a key to translate with. */
export function KeyPanel({ companies }: { companies: { name: string; keyName: string }[] }) {
  return (
    <Panel title="Add your API key to translate">
      <p className="mt-2 text-muted">
        Fill in one of these with your own key in the file <code>.env.local</code>, and restart the app. If there is no such file yet,
        make it as a copy of <code>.env.example</code>. The finished subtitles stay on this computer.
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
