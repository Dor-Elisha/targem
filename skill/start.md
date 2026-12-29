# Start: for an agent that was asked to set up Targem

Targem translates the subtitles of a TV or anime episode to Hebrew. The person who sent you here may not be technical. Your job is to get it working for them, not to explain how it is built.

## How to speak

- Use the language of the person, short sentences and everyday words. Say "a window will open", not "I will spawn a process".
- Do things yourself. Ask only for what you may not decide or cannot do: a choice, a permission, a key that has to be typed.
- Never ask for an API key or a password in the conversation, and do not read `.env.local`. If the person pastes a key here anyway, do not use it. Suggest that they replace it, because it is now stored in the conversation.

## 1. Install

Look first: if Targem is already on this computer, use it and go to step 2.

1. Check `node --version`. Version 22 or newer is needed. If it is missing or older, say that Targem needs a free program called Node.js, and offer to install it: from https://nodejs.org, or with the package manager that is already there. Wait for a yes.
2. Choose a folder that will stay, such as `Targem` in the home folder, never a temporary one. If you may write only in the current folder, use a folder inside it, or ask for permission. Tell the person where it is.
3. Download and prepare it. This takes a minute or two:

   ```bash
   git clone https://github.com/Dor-Elisha/targem.git <folder>
   cd <folder>
   npm install
   ```

   Without git, download https://github.com/Dor-Elisha/targem/archive/refs/heads/main.zip and unpack it there.

If your environment blocks the network or writing outside a folder, ask for that one permission and say what it is for.

## 2. Offer three ways

Unless the person already chose, ask one question with these three options, in your own words:

| Way | What the person gets | Needs a key? |
|---|---|---|
| Here in the conversation | They name an episode, a season or a whole series, and you translate it. It uses the plan of the agent they are talking to | No |
| The website | A page in their browser, only on their computer, where they choose an episode and watch the work | Yes |
| The terminal | A window that asks a few questions and then translates an episode or a season | Yes |

A key is an API key from Anthropic, OpenAI or Google, and that company charges for what is used. A ChatGPT, Claude or Gemini subscription is not a key. Someone without a key should translate in the conversation.

## 3. Open it

Run these in the folder of the project.

- **In the conversation:** read [`translate.md`](translate.md) and [`hebrew.md`](hebrew.md) completely, and follow them.
- **The terminal:** `npm run agent -- open terminal`. The window asks for the key, and nobody sees it while it is typed.
- **The website:** `npm run agent -- open settings` opens a text file. The person puts the key after the name of the company, and saves. When they say it is done, `npm run agent -- open website`. To end it later: `npm run agent -- close website`.

Each command says what to tell the person, also when a window could not be opened. If something fails, read [`problems.md`](problems.md).

## 4. Offer to remember it

Once something works, offer this, and do it only after a yes: "Do you want me to remember Targem, so that next time you can just ask for a translation in any conversation?"

Say what it adds: one small file with instructions in your skills folder. In Claude Code it also lets Targem's own commands run, and its work folder be written, without asking each time. Then run the one that fits you:

```bash
npm run agent -- install --for claude     # or codex, gemini, copilot, opencode
npm run agent -- install --for other      # an agent that reads ~/.agents/skills
```

`npm run agent -- uninstall` removes it. If your agent has no skills, tell the person which folder Targem is in, and that next time they can say: "Read skill/start.md in that folder and translate an episode for me."
