import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/react";
import "@fontsource/anton/latin-400.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/yellowtail/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cab Missions • Sunset City",
  description: "Race the clock for fares or cruise Sunset City by cab and plane.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
