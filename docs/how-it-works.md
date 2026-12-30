# How it works

[Back to the README](../README.md)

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

## Movies

A movie goes through the same steps, with these differences:

- **Before the start,** code looks at what the subtitle library has. It says when Hebrew already exists, and does not start when there is nothing to translate from. No model takes part in this.
- **Locate** has instructions of its own. A movie has one place in the library, so there is no season to search for. The agent compares the name, the year and the text.
- **Review** reads a movie of more than 500 lines in parts. Each part sees all of the Hebrew and the analysis, so names stay the same from the first scene to the last. Many corrections are asked for in several requests.
- **The other agents** get a short note that this is a movie. The instructions for episodes stay as they are.
- **Online there are no movies.** They are not part of the search, and the server refuses a direct request.

## Decisions

**Only one agent chooses its own actions.** Finding the right file needs judgment: the catalog and the subtitle library can disagree about season numbers, and a file may belong to another episode. The other steps always happen in the same order, so code decides when they run. That keeps the cost predictable and lets each step be tested alone. The agent loop is written here, in [`tool-agent.ts`](../src/engine/tool-agent.ts), without an agent framework.

**The engine does not know which company it talks to.** Agents use a small message format of their own ([`model.ts`](../src/engine/model.ts)), and one adapter for each company translates it to the official SDK. All three adapters pass [the same tests](../src/providers/models/models.test.ts). Reasoning that a model sends back is returned to it unchanged, and OpenAI and Google are asked not to store the conversation.

**Answers are checked, not trusted.** The agent can only choose a file it has listed and inspected. Each translation must cover every line exactly once. When an answer fails a check, the model is told what is wrong and gets one more try.

**Nothing is translated twice.** Finished episodes are marked in the list and can only be downloaded. A run checks again before its first model call, and once more just before saving.

**The demo stores nothing.** The id of a replay holds the moment it started, and the page follows from the clock ([`replay.ts`](../src/server/replay.ts)). Visitors never share a run, and a reload continues at the right place. In this mode the server creates no model client and no library, so the lock is not only a disabled button.

**Subtitles are untrusted text.** Strangers write them, so they are marked as data in every prompt. The agent that searches has read-only tools, and only code can save a file.

**Online, cost has a limit.** Before each call, the worst possible price is compared with what is left of the cap. The cap is $3 for a run ([`budget.ts`](../src/engine/budget.ts)). A run that reaches it stops, and resuming allows the same amount again. What each call cost is kept in the run's event log, when the prices of the model are known. An answer that breaks off midway is counted at its highest possible price.

**Interrupted runs continue.** Every finished step, scene and review round is saved. Resuming never pays for them again, and a run recognises its own file.

**A run is a series of short slices.** Each slice does one piece of work, such as one scene, and saves it. On a computer the slices follow one another in the same process. Online each one is a step of a [workflow](../src/workflows/translate.ts), which goes on in a new request when time runs short. The engine does not know the difference. Episodes with more than 200 lines are also analyzed in parts, so that no single answer takes too long.

**Access is decided on the server.** An invite link holds a random token, and only its hash is stored. A guest sees only their own runs. An episode is counted once, when its subtitles were found, so a failed search is free. The number of runs a guest may start in a day is limited too. Places are taken atomically: a person has one active run, and a series is translated by one run at a time, because its glossary is shared.

**A glossary grows with the series.** New names and terms are added after a verified save and marked as not approved. An existing entry never changes by itself; disagreements appear in the run report.

## Translating with your own AI agent

An agent that translates by itself uses `npm run agent`. The commands find a file, show it in parts, check the Hebrew and save it, and the agent only reads and writes text. It cannot change the timing, and an episode or a movie with a missing line is not saved. The work is kept in `data/agent`, so "continue" is enough in a new conversation. The quality depends on the agent, and the evals do not measure it.

The work of a finished episode stays there too, so the agent can correct one line without translating the rest again.

With your permission the agent also installs a small skill, one file that tells it where Targem is. It changes no permissions, unless you add `--without-asking`, which lets Claude Code run Targem's own commands without a question for each. `npm run agent -- uninstall` removes it.

## Quality

`evals/cases` holds 33 short dialogues written for this project, each aimed at one difficulty: gender of the speaker or the listener, groups, names that look like words, glossary terms, wrong English, split sentences, unknown gender and series made in English. The score is computed in code from required and forbidden Hebrew forms. A model also grades how natural the text sounds; that grade is reported separately.

```bash
npm run eval                                          # shows the number of cases and the cost cap
npm run eval -- --label new-prompt --yes              # runs them on the paid API
npm run eval -- --label no-review --no-review --yes   # the same, without the review step
npm run eval -- --label new-prompt --compare no-review
npm run eval -- --label openai --provider openai --yes  # with another company, without a cost cap
```
