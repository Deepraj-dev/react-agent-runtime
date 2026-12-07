import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
import { SiteChrome } from "./site-chrome";

export const metadata: Metadata = {
  title: {
    default: "React Agent Runtime — Build AI agents for React",
    template: "%s | React Agent Runtime",
  },
  description:
    "Open-source TypeScript infrastructure for React agents. Build with streaming, typed tools, generative UI, human approvals, and replay.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <SiteChrome>{children}</SiteChrome>
      </body>
    </html>
  );
}
