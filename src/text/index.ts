import { en, type Text } from "./en";
import { he } from "./he";
import type { Language } from "./language";

export type { Text };

const texts: Record<Language, Text> = { en, he };
export const textOf = (language: Language): Text => texts[language];
