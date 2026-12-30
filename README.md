# Targem

[![CI](https://github.com/Dor-Elisha/targem/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Dor-Elisha/targem/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Node.js 22 or newer](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org)

**Targem makes Hebrew subtitles for TV series, anime and movies.** You name an episode or a movie. Targem finds its existing subtitles, usually in English, translates them to natural Hebrew with AI, checks the result and gives you a subtitle file (`.srt`) for your video player.

It is free and open source, and runs on your own computer. *Targem* (תרגם) is Hebrew for "translate". To see it work without installing anything, open the [online demo](https://targem.dorelisha.dev), which replays a real translation.

![An episode being translated: Locate and Analyze are done, and Translate is writing the Hebrew scene by scene](docs/run.png)

**Why not translate line by line?** Hebrew marks gender in "you", in verbs and in adjectives, and English hides it. A line-by-line translation therefore often addresses a woman as a man. Targem first reads the whole episode or movie, together with the same subtitles in other languages, and works out who is speaking to whom. Only then does it translate.

## Contents

- [Three ways to use it](#three-ways-to-use-it)
- [Start with an AI agent](#start-with-an-ai-agent)
- [Common questions](#common-questions)
- [Run it yourself](#run-it-yourself)
- [How it works](#how-it-works)
- [Development](#development)
- [Limits](#limits)
- [License](#license)

## Three ways to use it

| Way | Good for | What it looks like | Needs an API key? |
|---|---|---|---|
| **An AI agent** | Anyone, also without technical knowledge | You ask in your own words, and the agent translates an episode, a season, a whole series or a movie in the conversation | No. It uses the plan you have with the agent |
| **The website** | Choosing an episode or a movie and watching the work | A page in your browser, only on your computer. One at a time | Yes |
| **The terminal** | An episode, a whole season or a movie | A window that asks a few questions | Yes |

An API key is a secret code from an AI company that lets a program use its model. The company charges for what is used. A ChatGPT, Claude or Gemini subscription is not an API key.

## Start with an AI agent

This is the easiest way. Paste this into Claude Code, Codex, Gemini CLI or another agent that can run commands on your computer:

```text
Set up https://github.com/Dor-Elisha/targem for me and help me use it. Start with skill/start.md in that repository.
```

The agent installs Targem, asks which of the three ways you want, and opens the website or the terminal for you if you choose one of them. After that, ask in any language:

- "Translate episode 5 of season 2 of Black Clover to Hebrew"
- "Translate the whole first season"
- "Translate the movie Your Name to Hebrew"
- "Continue", also in a new conversation
- "The line at 12:40 is wrong, she is talking to a man", for an episode or a movie that the agent translated

A chat that cannot run commands on your computer, such as an ordinary chat in the browser, can explain Targem but cannot install or run it.

> **For the agent:** read [`skill/start.md`](skill/start.md) first. Never ask for an API key in the conversation.

## Common questions

**What does it cost?** Targem is free. In a conversation, the agent uses your plan with it, and a long season can reach the limit of that plan. With an API key you pay the company. One recorded episode with the default Anthropic model cost about $0.60.

**How long does it take?** The recorded episode took over four minutes on the website. A movie takes longer than an episode, and so can an agent in a conversation.

**Where do the subtitles come from?** From OpenSubtitles, through the public addresses of Stremio. An episode or a movie that has no subtitles there in another language cannot be translated.

**Does it need the video?** No. Targem never downloads or changes a video. It keeps the timing of the subtitles it found, so they fit when your video is the same version.

**Can it translate movies?** Yes, on your own computer. If Hebrew subtitles already exist for a movie, Targem says so first, and you can still translate it. The online site translates only episodes.

**Can it translate to other languages?** No, only to Hebrew.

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

Then use it in the terminal or in the browser. They keep their work in the `data` folder, so an episode or a movie that was translated in one is ready in the other, and names learned in one help the other.

### In the terminal

```bash
npm run terminal
```

It asks for your key and for the series or the movie. For a series it also asks for the season, and then translates one episode or all of it. The key is not shown, and it is saved in `.env.local` only if you agree. One episode or a movie is saved to your Downloads folder when you say yes. A season gets a folder of its own there, and each file is saved as soon as it is ready.

Press Ctrl+C to stop. The next start offers to continue, and finished work is not paid for again. An episode that cannot be translated does not stop the season. A rejected key does, and so do three failures in a row.

### In the browser

```bash
npm run dev
```

Open `http://127.0.0.1:3200`. The first time, the page shows how to add your key in three steps:

1. **Get a key** from one of the companies in the table above.
2. **Give it to Targem.** Copy the line from the page into a new terminal window. A text file opens. Paste the key right after the `=` of its company, and save.
3. **Refresh the page.**

Then choose an episode or a movie, and download the file when the translation is ready. The key is saved in `.env.local`, only on your computer.

### Files, keys and cost

Finished files are kept in `data/subtitles`, and an episode or a movie that is there is not translated again. Delete its file to start over.

The app uses the company whose key it finds, in the order of the table. With several keys, the terminal asks which one to use. `TARGEM_MODEL` selects another model of that company. The prompts were written and tuned with Claude.

You pay that company for what you use, and the app sets no limit. The dialogue is sent to it for translation. Google also has a free tier, with lower rate limits, and uses what is sent there to improve its products. The finished files are not uploaded anywhere. The app answers only on your own computer.

## How it works

```mermaid
flowchart LR
    Locate --> Analyze --> Translate --> Review
    Review -- "problems, up to 2 rounds" --> Translate
    Review --> Check --> Save
```

Four agents share the work: one finds the right file, one reads the whole episode or movie, one translates it scene by scene, and one reviews the Hebrew and sends problems back. Code does the rest: it checks lines and timing, saves the file and remembers names for the next episode.

- **Only the agent that searches chooses its own actions.** The other steps have a fixed order, so the cost is predictable and each step is tested alone.
- **Works with Anthropic, OpenAI and Google** through one small adapter each, without an agent framework.
- **Answers are checked, not trusted.** Every line must be translated exactly once, and subtitles are treated as untrusted text.
- **Interrupted work continues.** Finished steps are saved and never paid for twice.
- **Quality is measured** on 33 dialogues written for this project.

[How it works](docs/how-it-works.md) explains each decision, and [Put it online](docs/deploy.md) explains the demo, invites and your own deployment.

## Development

```text
src/engine/      Agents, prompts, pipeline and file rules. Knows nothing about Next.js or React
src/providers/   models, stremio (subtitles and catalog), storage (files or Redis), fake (invented series and movies for tests)
src/server/      Settings, access, request checks, active runs and the demo replay
src/terminal/    The conversation of npm run terminal. Does not load the website
src/agent/       The commands for an agent that translates in a conversation
skill/           What that agent reads: setting up, translating, Hebrew, problems
src/workflows/   Runs that continue across requests
src/recordings/  The event log of the run that the demo plays
src/app/         Pages and routes
src/components/  Interface: search, run, access, and the shared parts in ui
evals/           Quality cases, scoring and reports
docs/            How it works, and how to put it online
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
- Without Arabic or Portuguese subtitles, or those in the original language, gender is less certain. The report says when they were missing and lists the lines the translator was unsure of.
- An episode or a movie without English subtitles is translated from another language. The evals cover only English sources, so the quality of the others was not measured.
- It was built and tried on a Mac. Windows and Linux have not been tried on a real computer.
- Setting up and translating with an agent was tried with Claude, on invented episodes. Codex, Gemini CLI, GitHub Copilot and OpenCode are supported by their documentation, but a full translation was not tried in them.
- Movies were tested with invented subtitles of 2,000 lines. No real movie has been translated yet, and the evals cover only short dialogues.
- A movie can have up to 4,000 lines, and an episode up to 1,200.
- One person translates one episode or movie at a time. The demo has no such limit.
- A guest's run stops at the cost cap, which is enough for about 750 lines. The owner can resume it.

## License

[MIT](LICENSE). It does not cover the recorded run in `src/recordings`, which quotes dialogue from Black Clover. That dialogue belongs to its owners.
