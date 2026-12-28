import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Targem",
  description: "Translates episode subtitles to Hebrew.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
