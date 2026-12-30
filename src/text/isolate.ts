/**
 * Keeps a name in one piece inside a sentence of the other direction, so that its punctuation and digits stay in place.
 * These invisible characters also work where markup cannot, such as the title of a tab or an option of a list.
 */
export const isolate = (name: string): string => `\u2068${name}\u2069`;
