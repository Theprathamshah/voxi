import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ClearMic - Voice Isolation & Background Noise Suppression",
  description: "Extract audio from video files and remove background noise entirely in your browser with AI-powered voice isolation.",
};

import { PHProvider } from "./providers";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script src="/coi-serviceworker.js" defer async></script>
      </head>
      <body className="min-h-full flex flex-col">
        <PHProvider>{children}</PHProvider>
      </body>
    </html>
  );
}
