export const MOVIE_VERSION = "1";

const MOVIE_NOTE = `This is a movie, not an episode
- Where these instructions speak of an episode or a series, they mean this movie.
- The whole story is in this file. There are no earlier episodes, so the glossary may be empty.
- A movie is long: keep names, terms and the way two characters address each other the same from its first scene to its last, unless the story changes them.`;

/** The instructions for an episode, explained at the end when it is a movie. */
export const withMovieNote = (text: string, isMovie = false): string => (isMovie ? `${text}\n\n${MOVIE_NOTE}` : text);
