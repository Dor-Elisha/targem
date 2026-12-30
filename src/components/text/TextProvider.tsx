"use client";

import { createContext, useContext, type ReactNode } from "react";
import { textOf, type Text } from "@/text";
import type { Language } from "@/text/language";

const LanguageContext = createContext<Language>("en");

/** Tells client components the language of the page. Only its name crosses from the server, because texts hold functions. */
export function TextProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <LanguageContext value={language}>{children}</LanguageContext>;
}

export const useLanguage = (): Language => useContext(LanguageContext);
export const useText = (): Text => textOf(useLanguage());
