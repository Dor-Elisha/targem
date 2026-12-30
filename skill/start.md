# Start: for an agent that was asked to set up Targem

Targem translates the subtitles of TV episodes, anime and movies to Hebrew. The person who sent you here may not be technical. Your job is to get it working for them, not to explain how it is built.

## How to speak

- Use the language of the person, short sentences and everyday words. Say "a window will open", not "I will spawn a process".
- Do things yourself. Ask only for what you may not decide or cannot do: a choice, a permission, a key that has to be typed.
- Never ask for an API key or a password in the conversation, and do not read `.env.local`. If the person pastes a key here anyway, do not use it. Suggest that they replace it, because it is now stored in the conversation.

## 1. Install

Did you already download the repository to read this? Move that folder to its permanent place below instead of downloading it again. If the person says that Targem is already on this computer, use that one.

1. Check `node --version`. Version 22 or newer is needed. If it is missing or older, say that Targem needs a free program called Node.js, and offer to install it: from https://nodejs.org, or with the package manager that is already there. Wait for a yes.
2. Choose a folder that will stay, such as `Targem` in the home folder, never a temporary one. If you may write only in the current folder, use a folder inside it, or ask for permission. Tell the person where it is.
3. Download and prepare it. This takes a minute or two:

   ```bash
   git clone https://github.com/Dor-Elisha/targem.git <folder>
   cd <folder>
   npm install
   ```

   `npm install` may end with warnings about vulnerabilities. Leave them, and do not run `npm audit fix --force`, which can break the app.

   Without git, download https://github.com/Dor-Elisha/targem/archive/refs/heads/main.zip and unpack it there.

If your environment blocks the network or writing outside a folder, ask for that one permission and say what it is for.

## 2. Offer three ways

Unless the person already chose, ask one question with these three options, in your own words:

| Way | What the person gets | Needs a key? |
|---|---|---|
| Here in the conversation | They name an episode, a season, a whole series or a movie, and you translate it. It uses the plan of the agent they are talking to | No |
| The website | A page in their browser, only on their computer, where they choose an episode or a movie and watch the work | Yes |
| The terminal | A window that asks a few questions and then translates an episode, a season or a movie | Yes |

### What a key is

Explain it only to someone who chose the website or the terminal, or who asks:

- An API key is a long secret code, like a password. With it, Targem uses the model of one company, and that company charges the person for what is used. A ChatGPT, Claude or Gemini subscription is not a key.
- It is made on a page of the company, with an account that has credit: [Anthropic](https://platform.claude.com/settings/keys), [OpenAI](https://platform.openai.com/api-keys) or [Google](https://aistudio.google.com/apikey). On the same page an old key can be deleted and replaced.
- The price depends on the company and the episode. One recorded episode with Anthropic's default model cost about $0.60. Targem sets no limit on this computer, so suggest a monthly limit on the page of the company, where there is one.

Someone without a key should translate in the conversation.

## 3. Open it

Run these in the folder of the project.

- **In the conversation:** read [`translate.md`](translate.md) and [`hebrew.md`](hebrew.md) completely, and follow them.
- **The terminal:** `npm run agent -- open terminal`. The window is in English, so tell the person what it asks: the key, which is not shown while it is typed, the name of the series or the movie in English letters, and for a series the season, and one episode or all of it. The files go to Downloads. Ctrl+C stops, and the next start offers to continue. You cannot see that window, so ask whether it is open and what it says.
- **The website:** `npm run agent -- open settings` opens a text file. The person puts the key after the name of the company, and saves. When they say it is done, `npm run agent -- open website`. The page is in English too. Tell the person: type the name of the series or the movie and choose it from the list, for a series choose a season and an episode, press Translate and wait, and then press Download subtitles. An episode takes a few minutes and a movie longer, and Targem stays open until it is done. To end it later: `npm run agent -- close website`.

A subtitle file ends with `.he.srt`. Most video players show it when it lies next to the video under the same name, or when it is dragged onto the video.

Each command says what to tell the person, also when a window could not be opened. If something fails, read [`problems.md`](problems.md).

## 4. Offer to remember it

After the first translated episode, or when the person says that the website or the terminal works, offer this, and do it only after a yes: "Do you want me to remember Targem, so that next time you can just ask for a translation in any conversation?"

Say what it adds: one small file with instructions in your skills folder. Then run the one that fits you:

```bash
npm run agent -- install --for claude     # or codex, gemini, copilot, opencode
npm run agent -- install --for other      # an agent that reads ~/.agents/skills
```

In Claude Code a long season can ask for permission many times. If that bothers the person, they can allow Targem's own commands, and writing in its work folder, without a question each time. This gives you more freedom, so it is their decision and not yours: explain it, and let them run the line themselves, from the folder of the project:

```bash
npm run agent -- install --for claude --without-asking
```

`npm run agent -- uninstall` removes it. If your agent has no skills, tell the person which folder Targem is in, and that next time they can say: "Read skill/start.md in that folder and translate an episode or a movie for me."
