import type { Metadata } from "next";
import { Heebo, Schibsted_Grotesk } from "next/font/google";
import { TextProvider } from "@/components/text/TextProvider";
import { currentLanguage, currentText } from "@/server/text";
import { directionOf } from "@/text/language";
import "./globals.css";

const latin = Schibsted_Grotesk({ variable: "--font-latin", subsets: ["latin"] });
const hebrew = Heebo({ variable: "--font-hebrew", subsets: ["hebrew", "latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const { description } = await currentText();
  return { title: { default: "Targem", template: "%s · Targem" }, description };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const language = await currentLanguage();
  return (
    <html lang={language} dir={directionOf(language)} className={`${latin.variable} ${hebrew.variable}`}>
      <body>
        <TextProvider language={language}>{children}</TextProvider>
      </body>
    </html>
  );
}
