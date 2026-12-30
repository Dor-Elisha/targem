/** The poster of a series in the public catalog. */
export const posterOf = (imdb: string): string => `https://images.metahub.space/poster/small/${imdb}/img`;

/** The same poster, large enough to stand beside a title. */
export const largePoster = (poster: string): string => poster.replace("/poster/small/", "/poster/medium/");
