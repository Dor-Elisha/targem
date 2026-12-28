export const MAX_EPISODES = 20;
export const DEFAULT_EPISODES = 3;

export const countEpisodes = (count: number): string => `${count} ${count === 1 ? "episode" : "episodes"}`;
