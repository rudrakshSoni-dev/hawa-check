import type { Metadata } from "next";
import { Baloo_2, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Display face: Baloo 2 by Ek Type, a rounded Indian typeface with Devanagari.
const baloo = Baloo_2({
  variable: "--font-baloo",
  subsets: ["latin", "devanagari"],
});

const description =
  "Khelna hai? Pehle hawa check karo. Is the air fit for outdoor sport right now? Every stadium and sports centre in India, rated on an honest PM2.5 range, near you or anywhere you pick.";

export const metadata: Metadata = {
  title: "Hawa Check · is the air fit to play?",
  applicationName: "Hawa Check",
  description,
  openGraph: {
    title: "Hawa Check",
    description,
    type: "website",
    locale: "en_IN",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${baloo.variable} font-sans antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
