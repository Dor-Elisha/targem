import { cookies } from "next/headers";
import { textOf, type Text } from "@/text";
import { LANGUAGE_COOKIE, readLanguage, type Language } from "@/text/language";

/** The language this browser chose. */
export const currentLanguage = async (): Promise<Language> => readLanguage((await cookies()).get(LANGUAGE_COOKIE)?.value);

export const currentText = async (): Promise<Text> => textOf(await currentLanguage());
