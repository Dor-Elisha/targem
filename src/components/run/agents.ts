import type { VideoRef } from "@/engine/types";
import { isMovie } from "@/engine/video";
import type { Agent } from "@/lib/stage";

type AgentWords = { name: string; next: string; working: string; done: string };

/** What an agent is called, and its job in plain words before, during and after the work. */
export function wordsOf(agent: Agent, target: VideoRef): AgentWords {
  switch (agent) {
    case "locate":
      return {
        name: "Locate",
        next: "Finds the right subtitles",
        working: "Finding the right subtitles",
        done: "Found the right subtitles",
      };
    case "analyze": {
      const whole = `the whole ${isMovie(target) ? "movie" : "episode"}`;
      return { name: "Analyze", next: `Reads ${whole}`, working: `Reading ${whole}`, done: `Read ${whole}` };
    }
    case "translate":
      return { name: "Translate", next: "Writes the Hebrew", working: "Writing the Hebrew", done: "Wrote the Hebrew" };
    case "review":
      return { name: "Review", next: "Checks every line", working: "Checking every line", done: "Checked every line" };
  }
}
