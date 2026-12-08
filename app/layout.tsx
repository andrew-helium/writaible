import type { Metadata, Viewport } from "next";
import { Geist_Mono, Newsreader, Outfit } from "next/font/google";
import { ProjectProvider } from "@/components/project-provider";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
});

const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "WritAIble",
  description:
    "A calm workspace for breaking an academic writing assignment into steps and making your own decisions with a tutor.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#e7eee6",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${newsreader.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <a className="skip-link" href="#main">
          Skip to the page
        </a>
        <ProjectProvider>{children}</ProjectProvider>
      </body>
    </html>
  );
}
