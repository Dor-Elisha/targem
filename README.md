# Targem

Search for a series and choose an episode. Targem finds its subtitles, translates them to Hebrew, reviews the result and gives you a file to download. It runs on your own computer with your own API key. There is also an [online demo](https://targem.dorelisha.dev).

![A finished run: the six steps and a line that the review corrected](docs/run.png)

Hebrew marks gender in "you", in verbs and in adjectives, and English hides it. A line-by-line translation therefore often addresses a woman as a man. Targem first reads the whole episode, together with the same subtitles in other languages, and works out who is speaking to whom. Only then does it translate.

## Ask your agent

Paste this into Claude Code, Codex, Gemini CLI or another agent that can run commands on your computer:

```text
Set up https://github.com/Dor-Elisha/targem for me and help me use it. Start with skill/start.md in that repository.
```

The agent installs Targem and opens the website or the terminal for you. It can also translate in the conversation itself, one episode, a season or a whole series. That needs no API key, and uses the plan you have with the agent.

> **For the agent:** read [`skill/start.md`](skill/start.md) first. Never ask for an API key in the conversation.

## Run it yourself

Requires Node 22 and an API key from one of these companies. A ChatGPT, Claude or Gemini subscription is not an API key.

| Company | Setting | Model |
|---|---|---|
| [Anthropic](https://platform.claude.com/settings/keys) | `ANTHROPIC_API_KEY` | `claude-sonnet-5-6` |
| [OpenAI](https://platform.openai.com/api-keys) | `OPENAI_API_KEY` | `gpt-6.2-sol` |
| [Google](https://aistudio.google.com/apikey) | `GEMINI_API_KEY` | `gemini-helium` |

```bash
git clone https://github.com/Dor-Elisha/targem.git
cd targem
npm install
```

Then use it in the terminal or in the browser. They keep their work in the `data` folder, so an episode that was translated in one is ready in the other, and names learned in one help the other.

### In the terminal

```bash
npm run terminal
```

It asks for your key, the series and the season, and then translates one episode or the whole season. The key is not shown, and it is saved in `.env.local` only if you agree. One episode is saved to your Downloads folder when you say yes. A season gets a folder of its own there, and each file is saved as soon as it is ready.

Press Ctrl+C to stop. The next start offers to continue, and finished work is not paid for again. An episode that cannot be translated does not stop the season. A rejected key does, and so do three failures in a row.

### In the browser

```bash
cp .env.example .env.local
```

Put your key next to its setting in `.env.local`, and start the app:

```bash
npm run dev
```

Open `http://127.0.0.1:3200`, choose an episode and download the file when the run ends.

### Files, keys and cost

Finished files are kept in `data/subtitles`, and an episode that is there is not translated again. Delete its file to start over.

The app uses the company whose key it finds, in the order of the table. With several keys, the terminal asks which one to use. `TARGEM_MODEL` selects another model of that company. The prompts were written and tuned with Claude.

You pay that company for what you use, and the app sets no limit. The dialogue is sent to it for translation. Google also has a free tier, with lower rate limits, and uses what is sent there to improve its products. The finished files are not uploaded anywhere. The app answers only on your own computer.

### In a conversation

An agent that translates by itself uses `npm run agent`. The commands find a file, show it in parts, check the Hebrew and save it, and the agent only reads and writes text. It cannot change the timing, and an episode with a missing line is not saved. The work is kept in `data/agent`, so "continue" is enough in a new conversation. The quality depends on the agent, and the evals do not measure it.

With your permission the agent also installs a small skill, one file that tells it where Targem is. It changes no permissions, unless you add `--without-asking`, which lets Claude Code run Targem's own commands without a question for each. `npm run agent -- uninstall` removes it.

## Put it online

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
2. Add the settings from [`.env.example`](.env.example) to the production environment. A public address always uses Anthropic, because the cost cap needs known prices. Use a separate key with a monthly limit.
3. Deploy, open `/admin` and create a link.

If the key, the password or the address of the site is missing, the app shows only the demo.

## How it works

```mermaid
flowchart LR
    Locate --> Analyze --> Translate --> Review
    Review -- "problems, up to 2 rounds" --> Translate
    Review --> Check --> Save
```

| Step | Who does it | What it does |
|---|---|---|
| Locate | Agent with tools | Finds a file that belongs to the chosen episode: English, or else the original language or the most complete file |
| Analyze | Model call | Reads the whole episode: scenes, speakers, gender, new names, wrong English |
| Translate | Model calls | Translates scene by scene, with the analysis and all earlier Hebrew |
| Review | Model calls | Reads the Hebrew as a viewer, then checks it against the analysis |
| Check | Code | Verifies lines, characters and timing before anything is saved |
| Save | Code | Stores the file, reads the copy back, compares it and updates the glossary |

**Only one agent chooses its own actions.** Finding the right file needs judgment: the catalog and the subtitle library can disagree about season numbers, and a file may belong to another episode. The other steps always happen in the same order, so code decides when they run. That keeps the cost predictable and lets each step be tested alone. The agent loop is written here, in [`tool-agent.ts`](src/engine/tool-agent.ts), without an agent framework.

**The engine does not know which company it talks to.** Agents use a small message format of their own ([`model.ts`](src/engine/model.ts)), and one adapter for each company translates it to the official SDK. All three adapters pass [the same tests](src/providers/models.test.ts). Reasoning that a model sends back is returned to it unchanged, and OpenAI and Google are asked not to store the conversation.

**Answers are checked, not trusted.** The agent can only choose a file it has listed and inspected. Each translation must cover every line exactly once. When an answer fails a check, the model is told what is wrong and gets one more try.

**Nothing is translated twice.** Finished episodes are marked in the list and can only be downloaded. A run checks again before its first model call, and once more just before saving.

**The demo stores nothing.** The id of a replay holds the moment it started, and the page follows from the clock ([`replay.ts`](src/server/replay.ts)). Visitors never share a run, and a reload continues at the right place. In this mode the server creates no model client and no library, so the lock is not only a disabled button.

**Subtitles are untrusted text.** Strangers write them, so they are marked as data in every prompt. The agent that searches has read-only tools, and only code can save a file.

**Online, cost has a limit.** Before each call, the worst possible price is compared with what is left of the cap. The cap is $3 for a run ([`budget.ts`](src/engine/budget.ts)). A run that reaches it stops, and resuming allows the same amount again. What each call cost is kept in the run's event log, when the prices of the model are known. An answer that breaks off midway is counted at its highest possible price.

**Interrupted runs continue.** Every finished step, scene and review round is saved. Resuming never pays for them again, and a run recognises its own file.

**A run is a series of short slices.** Each slice does one piece of work, such as one scene, and saves it. On a computer the slices follow one another in the same process. Online each one is a step of a [workflow](src/workflows/translate.ts), which goes on in a new request when time runs short. The engine does not know the difference. Episodes with more than 200 lines are also analyzed in parts, so that no single answer takes too long.

**Access is decided on the server.** An invite link holds a random token, and only its hash is stored. A guest sees only their own runs. An episode is counted once, when its subtitles were found, so a failed search is free. The number of runs a guest may start in a day is limited too. Places are taken atomically: a person has one active run, and a series is translated by one run at a time, because its glossary is shared.

**A glossary grows with the series.** New names and terms are added after a verified save and marked as not approved. An existing entry never changes by itself; disagreements appear in the run report.

## Quality

`evals/cases` holds 33 short dialogues written for this project, each aimed at one difficulty: gender of the speaker or the listener, groups, names that look like words, glossary terms, wrong English, split sentences, unknown gender and series made in English. The score is computed in code from required and forbidden Hebrew forms. A model also grades how natural the text sounds; that grade is reported separately.

```bash
npm run eval                                          # shows the number of cases and the cost cap
npm run eval -- --label new-prompt --yes              # runs them on the paid API
npm run eval -- --label no-review --no-review --yes   # the same, without the review step
npm run eval -- --label new-prompt --compare no-review
npm run eval -- --label openai --provider openai --yes  # with another company, without a cost cap
```

## Code

```text
src/engine/      Agents, prompts, pipeline and file rules. Knows nothing about Next.js or React
src/providers/   Models, subtitle sources, finished files, storage in files or Redis, and fakes for tests
src/server/      Settings, access, request checks, active runs and the demo replay
src/terminal/    The conversation of npm run terminal. Does not load the website
src/agent/       The commands for an agent that translates in a conversation
skill/           What that agent reads: setting up, translating, Hebrew, problems
src/workflows/   Runs that continue across requests
src/recordings/  The event log of the run that the demo plays
src/app/         Pages and routes
src/components/  Interface
evals/           Quality cases, scoring and reports
data/            Your runs, glossaries and finished subtitles. Not in git
```

| Command | What it does |
|---|---|
| `npm test` | Unit and full-pipeline tests, with a scripted model |
| `npm run e2e` | Browser tests against a production build. Needs Google Chrome |
| `npm run lint`, `npm run typecheck` | Static checks, including the boundaries around `src/engine`, `src/terminal` and `src/agent` |

None of these calls a paid service.

## Limits

- Timing is copied from the source file and is not checked against your video.
- Without Arabic or Portuguese subtitles for the episode, or those in its original language, gender is less certain. The report says when they were missing and lists the lines the translator was unsure of.
- An episode without English subtitles is translated from another language. The evals cover only English sources, so the quality of the others was not measured.
- One person translates one episode at a time. The demo has no such limit.
- A guest's run stops at the cost cap, which is enough for about 750 lines. The owner can resume it.

## License

[MIT](LICENSE). It does not cover the recorded run in `src/recordings`, which quotes dialogue from Black Clover. That dialogue belongs to its owners.
