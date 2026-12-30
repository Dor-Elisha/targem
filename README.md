# Targem

**Targem makes Hebrew subtitles for TV series and anime.** You name an episode. Targem finds its existing subtitles, usually in English, translates them to natural Hebrew with AI, checks the result and gives you a subtitle file (`.srt`) for your video player.

It is free and open source, and runs on your own computer. *Targem* (תרגם) is Hebrew for "translate". To see it work without installing anything, open the [online demo](https://targem.dorelisha.dev), which replays a real translation.

![An episode being translated: Locate and Analyze are done, and Translate is writing the Hebrew scene by scene](docs/run.png)

**Why not translate line by line?** Hebrew marks gender in "you", in verbs and in adjectives, and English hides it. A line-by-line translation therefore often addresses a woman as a man. Targem first reads the whole episode, together with the same subtitles in other languages, and works out who is speaking to whom. Only then does it translate.

## Three ways to use it

| Way | Good for | What it looks like | Needs an API key? |
|---|---|---|---|
| **An AI agent** | Anyone, also without technical knowledge | You ask in your own words, and the agent translates an episode, a season or a whole series in the conversation | No. It uses the plan you have with the agent |
| **The website** | Choosing an episode and watching the work | A page in your browser, only on your computer. One episode at a time | Yes |
| **The terminal** | An episode or a whole season | A window that asks a few questions | Yes |

An API key is a secret code from an AI company that lets a program use its model. The company charges for what is used. A ChatGPT, Claude or Gemini subscription is not an API key.

## Start with an AI agent

This is the easiest way. Paste this into Claude Code, Codex, Gemini CLI or another agent that can run commands on your computer:

```text
Set up https://github.com/Dor-Elisha/targem for me and help me use it. Start with skill/start.md in that repository.
```

The agent installs Targem, asks which of the three ways you want, and opens the website or the terminal for you if you choose one of them. After that, ask in any language:

- "Translate episode 5 of season 2 of Black Clover to Hebrew"
- "Translate the whole first season"
- "Continue", also in a new conversation
- "The line at 12:40 is wrong, she is talking to a man", for an episode that the agent translated

A chat that cannot run commands on your computer, such as an ordinary chat in the browser, can explain Targem but cannot install or run it.

> **For the agent:** read [`skill/start.md`](skill/start.md) first. Never ask for an API key in the conversation.

## Common questions

**What does it cost?** Targem is free. In a conversation, the agent uses your plan with it, and a long season can reach the limit of that plan. With an API key you pay the company. One recorded episode with the default Anthropic model cost about $0.60.

**How long does it take?** The recorded episode took over four minutes on the website. An agent in a conversation can take longer.

**Where do the subtitles come from?** From OpenSubtitles, through the public addresses of Stremio. An episode that has no subtitles there in any language cannot be translated.

**Does it need the video?** No. Targem never downloads or changes a video. It keeps the timing of the subtitles it found, so they fit when your video is the same version.

**Can it translate films, or to other languages?** No, only episodes of series, and only to Hebrew.

**Is the translation perfect?** No. It is made by AI. Lines that it was not sure of are listed, so that you can look at them.

**How do I watch with the file?** Put it beside the video under the same name, or drag it onto the video. Most players show it.

## Run it yourself

To install Targem without an agent, you need [Node.js](https://nodejs.org) 22 or newer, git, and an API key from one of these companies:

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
npm run dev
```

Open `http://127.0.0.1:3200`. The first time, the page shows how to add your key in three steps:

1. **Get a key** from one of the companies in the table above.
2. **Give it to Targem.** Copy the line from the page into a new terminal window. A text file opens. Paste the key right after the `=` of its company, and save.
3. **Refresh the page.**

Then choose an episode, and download the file when the translation is ready. The key is saved in `.env.local`, only on your computer.

### Files, keys and cost

Finished files are kept in `data/subtitles`, and an episode that is there is not translated again. Delete its file to start over.

The app uses the company whose key it finds, in the order of the table. With several keys, the terminal asks which one to use. `TARGEM_MODEL` selects another model of that company. The prompts were written and tuned with Claude.

You pay that company for what you use, and the app sets no limit. The dialogue is sent to it for translation. Google also has a free tier, with lower rate limits, and uses what is sent there to improve its products. The finished files are not uploaded anywhere. The app answers only on your own computer.

### How an agent translates

An agent that translates by itself uses `npm run agent`. The commands find a file, show it in parts, check the Hebrew and save it, and the agent only reads and writes text. It cannot change the timing, and an episode with a missing line is not saved. The work is kept in `data/agent`, so "continue" is enough in a new conversation. The quality depends on the agent, and the evals do not measure it.

The work of a finished episode stays there too, so the agent can correct one line without translating the rest again.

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
- It was built and tried on a Mac. Windows and Linux have not been tried on a real computer.
- Setting up and translating with an agent was tried with Claude, on invented episodes. Codex, Gemini CLI, GitHub Copilot and OpenCode are supported by their documentation, but a full translation was not tried in them.
- One person translates one episode at a time. The demo has no such limit.
- A guest's run stops at the cost cap, which is enough for about 750 lines. The owner can resume it.

## License

[MIT](LICENSE). It does not cover the recorded run in `src/recordings`, which quotes dialogue from Black Clover. That dialogue belongs to its owners.
