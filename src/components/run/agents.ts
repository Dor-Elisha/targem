import type { Agent } from "@/lib/stage";

type AgentWords = { name: string; next: string; working: string; done: string };

/** What each agent is called, and its job in plain words before, during and after the work. */
export const agentWords: Record<Agent, AgentWords> = {
  locate: {
    name: "Locate",
    next: "Finds the right subtitles",
    working: "Finding the right subtitles",
    done: "Found the right subtitles",
  },
  analyze: { name: "Analyze", next: "Reads the whole episode", working: "Reading the whole episode", done: "Read the whole episode" },
  translate: { name: "Translate", next: "Writes the Hebrew", working: "Writing the Hebrew", done: "Wrote the Hebrew" },
  review: { name: "Review", next: "Checks every line", working: "Checking every line", done: "Checked every line" },
};
