/** The language of the website itself. Subtitles are always translated to Hebrew. */
export type Language = "en" | "he";

export const LANGUAGE_COOKIE = "targem_language";

/** Reads the stored choice. Whoever did not choose gets English. */
export const readLanguage = (value: string | undefined): Language => (value === "he" ? "he" : "en");

export const directionOf = (language: Language) => (language === "he" ? "rtl" : "ltr");
