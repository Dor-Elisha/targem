import { languageName } from "@/engine/render";
import type { RunRecord, RunStatus } from "@/engine/run";
import type { StepName, VideoRef } from "@/engine/types";
import { isMovie, videoInWords, videoName, type Video } from "@/engine/video";
import type { Failure } from "@/lib/failure";
import { MOVIE_NOTES, MOVIE_PATIENCE, type MovieStatus } from "@/lib/movies";
import type { StepStatus } from "@/lib/progress";
import type { EpisodeBlock } from "@/lib/series";
import type { Agent } from "@/lib/stage";

export type AgentWords = { name: string; next: string; working: string; done: string };

const countEpisodes = (count: number): string => `${count} ${count === 1 ? "episode" : "episodes"}`;
const kindOf = (target: VideoRef): string => (isMovie(target) ? "movie" : "episode");
const listFormat = new Intl.ListFormat("en", { type: "disjunction" });

function agent(agent: Agent, target: VideoRef): AgentWords {
  switch (agent) {
    case "locate":
      return {
        name: "Locate",
        next: "Finds the right subtitles",
        working: "Finding the right subtitles",
        done: "Found the right subtitles",
      };
    case "analyze": {
      const whole = `the whole ${kindOf(target)}`;
      return { name: "Analyze", next: `Reads ${whole}`, working: `Reading ${whole}`, done: `Read ${whole}` };
    }
    case "translate":
      return { name: "Translate", next: "Writes the Hebrew", working: "Writing the Hebrew", done: "Wrote the Hebrew" };
    case "review":
      return { name: "Review", next: "Checks every line", working: "Checking every line", done: "Checked every line" };
  }
}

const statuses: Record<RunStatus, string> = { running: "Translating", interrupted: "Stopped", stopped: "Stopped", uploaded: "Ready" };
const blocks: Record<EpisodeBlock, string> = { finished: "Already translated", demo: "Not in the demo" };
const steps: Record<StepName, string> = {
  locate: "Locate",
  analyze: "Analyze",
  translate: "Translate",
  review: "Review",
  check: "Check",
  publish: "Save",
};
const stepStatuses: Record<StepStatus, string> = { waiting: "Waiting", working: "Working", done: "Done", stopped: "Stopped" };

/** Every text of the website. Functions stand where the languages build a sentence differently. */
export const en = {
  description: "Translates episode subtitles to Hebrew.",
  /** A name of a series, a file or a person, inside a text of this language. */
  name: (name: string): string => name,
  video: (video: Video): string => videoInWords(video),
  videoShort: (video: Video): string => videoName(video),
  episodeInSeries: (season: number, episode: number): string => `Season ${season}, episode ${episode}`,
  language: "Language",
  tryAgain: "Try again",
  translateToHebrew: "Translate to Hebrew",
  downloadSubtitles: "Download subtitles",
  alreadyTranslated: "Already translated",
  requestAccess: "Request access",
  othersNeedAccess: "Other episodes need access.",
  openActiveRun: "Open the active run",
  downloadFailed: "The subtitles could not be downloaded. Try again in a minute",
  failure: ({ error }: Pick<Failure, "error" | "code">): string => error,
  copy: { button: "Copy", copied: "Copied", failed: "Could not copy. Select the text and copy it yourself." },
  notFound: { title: "This page does not exist", back: "Go to the start" },

  home: {
    title: "Which episode do you want in Hebrew?",
    titleWithMovies: "What do you want in Hebrew?",
    manageAccess: "Manage access",
    episodesLeft: (left: number, all: number): string => `${left} of ${countEpisodes(all)} left`,
    noneLeft: "You have used all your episodes",
    noneLeftReason: "Your subtitles stay here, and you can still download them.",
    inviteEnded: "Your invite no longer works",
    inviteEndedReason: "You are back in the demo.",
    /** Before the address of the owner. */
    askOwner: (owner: string): string => `For access, contact ${owner} at`,
    translatingWith: (model: string): string => `Translating with ${model}.`,
    demoTitle: "See how it works",
    playDemo: "Play the demo",
    yourTranslations: "Your translations",
    statuses,
  },

  search: {
    series: { label: "Series", placeholder: "Search for a series", nothing: "No series found" },
    both: { label: "Series or movie", placeholder: "Search for a series or a movie", nothing: "No series or movies found" },
    kinds: { series: "Series", movie: "Movie" },
    searching: "Searching…",
    failed: "The search is not responding. Try again in a moment.",
  },

  choose: {
    anotherSeries: "Choose another series",
    somethingElse: "Choose something else",
    loadingSeasons: "Loading seasons…",
    seasonsFailed: "The seasons could not be loaded.",
    noEpisodes: "No episodes have aired yet.",
    season: "Season",
    seasonNumber: (season: number): string => `Season ${season}`,
    episode: "Episode",
    blocks,
    notChecked: "Could not check which episodes are already translated.",
    movie: "Movie",
    checkingMovie: "Checking which subtitles exist…",
    movieFailed: "The subtitles could not be checked.",
    movieNotes: MOVIE_NOTES as Record<MovieStatus, string[]>,
  },

  run: {
    notFound: "Run not found",
    title: (target: VideoRef): string => `Translating your ${kindOf(target)}`,
    saving: "Saving your subtitles",
    scenes: (done: number, total: number): string => `${done} of ${total} scenes are done`,
    moviePatience: MOVIE_PATIENCE,
    isRecording: "This is a recording of a real translation, played faster.",
    agents: "The agents",
    agent,
    states: { next: "Next", working: "Working", done: "Done" },
  },

  ready: {
    title: "Your subtitles are ready",
    allLines: (count: number): string => `All ${count} lines are in Hebrew.`,
    unconfirmed: (target: VideoRef): string =>
      `Check the first lines, because nothing confirmed that they belong to this ${kindOf(target)}.`,
    movieVersion: (file: string): string => `The timing follows this version of the movie: ${file}`,
    another: (target: VideoRef): string => (isMovie(target) ? "Translate something else" : "Translate another episode"),
    subtitles: "Subtitles",
    addToStremio: "Add to Stremio",
    addonNote: (owner: string): string =>
      `They are also in ${owner}'s Stremio addon. Add it once, and every translated episode shows up there automatically.`,
    addonHelp: "Did Stremio not open?",
    addonHelpText: "Copy this address and paste it in the search box of the Addons page in Stremio.",
    addonAddress: "Addon address",
    translatedLines: "Translated lines",
    demoLines: "These are real lines from the translation.",
    playAgain: "Play the demo again",
    translateEpisode: "Translate an episode",
  },

  stopped: {
    title: "The translation stopped",
    message: ({ message }: NonNullable<RunRecord["stop"]>): string => message,
    cutOff: (agent: Agent, target: VideoRef): string => `It was cut off while ${en.run.agent(agent, target).name} was working.`,
    cutOffSaving: "It was cut off while the subtitles were being saved.",
    kept: "The finished steps are kept, so it continues from there.",
    resume: "Continue",
    another: (target: VideoRef): string => (isMovie(target) ? "Choose something else" : "Choose another episode"),
  },

  invite: {
    tab: "Invite",
    title: (owner: string, episodes: number): string => `${owner} invited you to translate ${countEpisodes(episodes)}`,
    text: "Choose an episode of any series and get Hebrew subtitles, as a file or in Stremio. This browser will remember you.",
    start: "Start",
    ended: "This link no longer works",
    /** Before the address of the owner. */
    askForNew: (owner: string): string => `For a new one, contact ${owner} at`,
  },

  admin: {
    title: "Access",
    note: "Create a link for someone who may translate real episodes.",
    name: "Name",
    episodes: "Episodes",
    createLink: "Create link",
    newLink: "New link",
    linkFor: (name: string): string => `Link for ${name}`,
    linkNote: "Copy it now. It is not shown again, and anyone who has it can use these episodes.",
    whoHasAccess: "Who has access",
    nobody: "Nobody has access yet.",
    used: (used: number, all: number): string => `${used} of ${countEpisodes(all)} used`,
    revoke: "Revoke",
    revokeName: (name: string): string => `Revoke ${name}`,
    confirmRevoke: (name: string): string => `Revoke access for ${name}? Their link stops working.`,
    password: "Password",
    logIn: "Log in",
  },

  key: {
    title: "Add your API key to translate",
    note: "You do this once, and it takes a few minutes.",
    get: "Get a key",
    getText: "An API key is a secret code that lets Targem use an AI model. Sign in to one of these and create a key:",
    getNote: "A ChatGPT, Claude or Gemini subscription is not a key.",
    give: "Give it to Targem",
    giveText: "Open the Terminal app (Command Prompt on Windows), paste this line and press Enter:",
    line: "Line to paste",
    giveNote: "A text file opens. Paste your key right after the = sign of its company, and save the file.",
    refresh: "Refresh this page",
    refreshText: "These steps disappear, and you can translate. If they are still here, close Targem and start it again.",
  },

  details: {
    title: "Technical details",
    close: "Close",
    demo: "A recording of a real run, played in about 40 seconds instead of 4 minutes. The times inside the steps are the real ones.",
    stepList: "Steps",
    steps,
    stepStatuses,
    /** Set where the page shows another text than the one the app wrote. */
    originalMessage: null as string | null,
    corrections: "Corrections",
    line: (cue: number): string => `Line ${cue}`,
    before: "Before",
    after: "After",
    uncertain: "Uncertain lines",
    glossaryNew: "New in the glossary",
    glossaryConflicts: "Disagreements with the glossary",
    warnings: "Warnings",
    goodToKnow: "Good to know",
    confirmed: (target: VideoRef): string => `The subtitles were matched to the ${kindOf(target)}.`,
    unconfirmed: (target: VideoRef): string =>
      `Nothing in the subtitles confirmed that they belong to this ${kindOf(target)}, so check the first lines.`,
    missing: (languages: string[]): string =>
      `No ${listFormat.format(languages.map(languageName))} subtitles were available, so gender and meaning are less certain.`,
    otherSource: (language: string): string =>
      `There were no usable English subtitles, so this was translated from ${languageName(language)}.`,
    timing: (language: string): string => `Timing comes from the ${languageName(language)} file and was not checked against your video.`,
  },
};

export type Text = typeof en;
