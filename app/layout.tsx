import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Suspense } from "react";
import { ConnectionBanner } from "@/components/net/connection-banner";
import { NavProgress } from "@/components/nav/nav-progress";
import { COLLAPSE_SCRIPT } from "@/lib/sidebar-collapse";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Bois & Chiffons", template: "%s · Bois & Chiffons" },
  description: "Your AI marketing team: research, ideas, drafts and checks, approved by you.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: COLLAPSE_SCRIPT may add data-sidebar to <html> before React hydrates it.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Before first paint: a remembered collapsed sidebar renders collapsed, with no flash (lib/sidebar-collapse.ts). */}
        {/* A constant from our own code with no outside input, so the no-danger rule's XSS risk is absent here. */}
        {/* eslint-disable-next-line react/no-danger */}
        <script dangerouslySetInnerHTML={{ __html: COLLAPSE_SCRIPT }} />
      </head>
      <body className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}>
        {/* Suspense: it reads the URL's query, which would otherwise stop static pages being prerendered. */}
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        {children}
        <ConnectionBanner />
      </body>
    </html>
  );
}
