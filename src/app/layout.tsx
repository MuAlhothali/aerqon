import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/600.css";
import "@fontsource/cairo/700.css";
import "@fontsource/cairo/800.css";
import "@fontsource/bebas-neue/400.css";
import "./globals.css";
import "./premium.css";

export const metadata: Metadata = {
  title: "AERQON",
  description: "Cloud security evidence and remediation assurance.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
