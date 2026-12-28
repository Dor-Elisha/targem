# Targem

Search for a series and choose an episode. Targem finds its English subtitles, translates them to Hebrew, reviews the result and uploads it to a private Stremio addon. It runs on your own computer.

![A finished run: the six steps and a line that the review corrected](docs/run.png)

Hebrew marks gender in "you", in verbs and in adjectives, and English hides it. A line-by-line translation therefore often addresses a woman as a man. Targem first reads the whole episode, together with the same subtitles in other languages, and works out who is speaking to whom. Only then does it translate.

## Try it

Requires Node 22. No keys are needed:

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:3200`. The app starts as a demo: it replays a real translation of one episode, Black Clover S02E12, from its stored event log. The run took over four minutes and is played in about 40 seconds with the same proportions. The search uses the live Stremio catalog, and nothing is sent to a model or uploaded.

Real translation is locked until `TARGEM_LIVE=1` is set. Copy `.env.example` to `.env.local` and fill it in. You need an Anthropic API key and an addon that offers these routes:

| Route | Purpose |
|---|---|
| `POST /api/list` | Which episodes are already uploaded |
| `POST /api/upload` | Store a Hebrew file |
| `GET /file/<version>/<imdb>/<season>/<episode>.srt` | Read a file back |

## How it works

```mermaid
flowchart LR
    Locate --> Analyze --> Translate --> Review
    Review -- "problems, up to 2 rounds" --> Translate
    Review --> Check --> Publish
```

| Step | Who does it | What it does |
|---|---|---|
| Locate | Agent with tools | Finds an English file that belongs to the chosen episode |
| Analyze | Model call | Reads the whole episode: scenes, speakers, gender, new names, wrong English |
| Translate | Model calls | Translates scene by scene, with the analysis and all earlier Hebrew |
| Review | Model calls | Reads the Hebrew as a viewer, then checks it against the analysis |
| Check | Code | Verifies lines, characters and timing before anything is uploaded |
| Publish | Code | Uploads, downloads the copy, compares it and updates the glossary |

**Only one agent chooses its own actions.** Finding the right file needs judgment: the catalog and the subtitle library can disagree about season numbers, and a file may belong to another episode. The other steps always happen in the same order, so code decides when they run. That keeps the cost predictable and lets each step be tested alone. The agent loop is written here, in [`tool-agent.ts`](src/engine/tool-agent.ts), directly over the Anthropic SDK.

**Answers are checked, not trusted.** The agent can only choose a file it has listed and inspected. Each translation must cover every line exactly once. When an answer fails a check, the model is told what is wrong and gets one more try.

**Nothing is translated twice.** Episodes that are already stored on the addon are marked in the list and cannot be chosen. A run checks again before its first model call, and once more just before the upload.

**The demo stores nothing.** The id of a replay holds the moment it started, and the page follows from the clock ([`replay.ts`](src/server/replay.ts)). Visitors never share a run, and a reload continues at the right place. In this mode the server creates no model client and no addon client, so the lock is not only a disabled button.

**Subtitles are untrusted text.** Strangers write them, so they are marked as data in every prompt. The agent that searches has read-only tools, and only code can upload.

**Cost has a limit.** Before each call, the worst possible price is compared with what is left of the cap. The cap is $3 for a run ([`budget.ts`](src/engine/budget.ts)). A run that reaches it stops, and resuming allows the same amount again. What each call cost is kept in the run's event log under `data/`. An answer that breaks off midway is counted at its highest possible price.

**Interrupted runs continue.** Every finished step, scene and review round is saved. Resuming never pays for them again, and a run recognises its own upload.

**A glossary grows with the series.** New names and terms are added after a verified upload and marked as not approved. An existing entry never changes by itself; disagreements appear in the run report.

## Quality

`evals/cases` holds 33 short dialogues written for this project, each aimed at one difficulty: gender of the speaker or the listener, groups, names that look like words, glossary terms, wrong English, split sentences, unknown gender and series made in English. The score is computed in code from required and forbidden Hebrew forms. A model also grades how natural the text sounds; that grade is reported separately.

```bash
npm run eval                                          # shows the number of cases and the cost cap
npm run eval -- --label new-prompt --yes              # runs them on the paid API
npm run eval -- --label no-review --no-review --yes   # the same, without the review step
npm run eval -- --label new-prompt --compare no-review
```

## Code

```text
src/engine/      Agents, prompts, pipeline and file rules. Knows nothing about Next.js or React
src/providers/   Model, subtitle sources, addon, file storage, and fakes for tests
src/server/      Settings, request checks, the one active run and the demo replay
src/recordings/  The event log of the run that the demo plays
src/app/         Pages and routes
src/components/  Interface
evals/           Quality cases, scoring and reports
data/            Your runs and glossaries. Not in git
```

| Command | What it does |
|---|---|
| `npm test` | Unit and full-pipeline tests, with a scripted model |
| `npm run e2e` | Browser tests against a production build. Needs Google Chrome |
| `npm run lint`, `npm run typecheck` | Static checks, including the boundary around `src/engine` |

None of these calls a paid service.

## Limits

- Timing is copied from the English file and is not checked against your video.
- Without Arabic or Portuguese subtitles for the episode, or those in its original language, gender is less certain. The report says when they were missing and lists the lines the translator was unsure of.
- An episode without English subtitles is not translated.
- One episode runs at a time. The demo has no such limit.
