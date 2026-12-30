import type { Metadata } from "next";
import { Heebo, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const latin = Schibsted_Grotesk({ variable: "--font-latin", subsets: ["latin"] });
const hebrew = Heebo({ variable: "--font-hebrew", subsets: ["hebrew", "latin"] });

export const metadata: Metadata = {
  title: { default: "Targem", template: "%s · Targem" },
  description: "Translates episode subtitles to Hebrew.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${latin.variable} ${hebrew.variable}`}>
      <body>{children}</body>
    </html>
  );
}
