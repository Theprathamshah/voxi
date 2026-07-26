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
  metadataBase: new URL('https://voxi.ai'),
  title: "Voxi - Voice Isolation & Background Noise Suppression",
  description: "Extract audio from video files and remove background noise entirely in your browser with AI-powered voice isolation.",
  openGraph: {
    title: "Voxi - Voice Isolation & Background Noise Suppression",
    description: "Extract audio from video files and remove background noise entirely in your browser with AI-powered voice isolation.",
    url: "https://voxi.ai",
    siteName: "Voxi",
    images: [
      {
        url: "/logo.webp",
        width: 1024,
        height: 1024,
        alt: "Voxi - Professional Voice Isolation & Audio Extraction",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Voxi - Voice Isolation & Background Noise Suppression",
    description: "Extract audio from video files and remove background noise entirely in your browser with AI-powered voice isolation.",
    images: ["/logo.webp"],
  },
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icon.png",
  },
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
