import type { Metadata } from "next";
import { IBM_Plex_Sans_Hebrew } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const plex = IBM_Plex_Sans_Hebrew({
  variable: "--font-plex",
  subsets: ["latin", "hebrew"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "Targem", template: "%s · Targem" },
  description: "Translates episode subtitles to Hebrew.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={plex.variable}>
      <body>
        <header className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
          <Link href="/" className="text-lg font-semibold text-accent">
            Targem
          </Link>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
