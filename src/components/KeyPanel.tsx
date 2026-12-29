import { Panel } from "./Panel";

/** Shown on a person's own computer until there is a key to translate with. */
export function KeyPanel() {
  return (
    <Panel title="Add your API key to translate">
      <p className="mt-2 text-muted">
        Copy <code>.env.example</code> to <code>.env.local</code>, put your own Anthropic API key in <code>ANTHROPIC_API_KEY</code>, and
        restart the app. The key and the subtitles stay on this computer.
      </p>
    </Panel>
  );
}
