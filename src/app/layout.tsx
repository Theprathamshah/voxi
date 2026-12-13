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

// Public site URL, used for absolute OG/Twitter image links.
// Set NEXT_PUBLIC_SITE_URL to the domain you actually serve from.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://voxi.ai';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Voxi - Voice Isolation & Background Noise Suppression",
  description: "Extract audio from video files and remove background noise entirely in your browser with AI-powered voice isolation.",
  openGraph: {
    title: "Voxi - Voice Isolation & Background Noise Suppression",
    description: "Extract audio from video files and remove background noise entirely in your browser with AI-powered voice isolation.",
    url: SITE_URL,
    siteName: "Voxi",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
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
    images: ["/og-image.png"],
  },
  icons: {
    icon: "/favicon.webp",
    shortcut: "/favicon.webp",
    apple: "/favicon.webp",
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
      <body className="min-h-full flex flex-col">
        <PHProvider>{children}</PHProvider>
      </body>
    </html>
  );
}
