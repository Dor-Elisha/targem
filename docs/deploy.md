# Put it online

[Back to the README](../README.md)

Online, the owner pays, so everyone sees a demo: it replays a real translation of one episode, Black Clover S02E12, from its stored event log. The run took over four minutes and is played in about 40 seconds with the same proportions. Nothing is sent to a model or uploaded. `TARGEM_DEMO=1` shows the same demo on your computer.

Real translation takes an invite: the owner opens `/admin`, enters a name and a number of episodes, and sends the link that appears. The guest's browser remembers the invite, and the owner can revoke it at any time. When a run ends, the guest can download the file or add the addon to Stremio.

Finished files go to a private Stremio addon, which has to offer these routes:

| Route | Purpose |
|---|---|
| `POST /api/list` | Which episodes are already uploaded |
| `POST /api/upload` | Store a Hebrew file |
| `GET /file/<version>/<imdb>/<season>/<episode>.srt` | Read a file back |

The app is built for Vercel, where a request may last five minutes at most:

1. Import the repository as a project, and connect an Upstash Redis database to it.
2. Add the settings from [`.env.example`](../.env.example) to the production environment. A public address always uses Anthropic, because the cost cap needs known prices. Use a separate key with a monthly limit.
3. Deploy, open `/admin` and create a link.

If the key, the password or the address of the site is missing, the app shows only the demo.
