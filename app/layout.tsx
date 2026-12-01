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
  title: "Virtual Presets",
  description:
    "Audition and download chart-ready Serum, Analog Lab, Vital, and Omnisphere presets directly in your browser.",
  icons: {
    icon: "/logo-square.png",
    apple: "/logo-square.png",
  },
  openGraph: {
    title: "Virtual Presets",
    description:
      "Play every Serum, Analog Lab, Vital, and Omnisphere preset live in your browser before spending a single credit.",
    url: "https://www.virtualpresets.com",
    siteName: "Virtual Presets",
    images: [
      {
        url: "/logo-wide.png",
        width: 1200,
        height: 630,
        alt: "Virtual Presets",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Virtual Presets",
    description:
      "Play every Serum, Analog Lab, Vital, and Omnisphere preset live in your browser before spending a single credit.",
    images: ["/logo-wide.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
