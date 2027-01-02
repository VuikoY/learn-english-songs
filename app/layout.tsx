import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies, headers } from "next/headers";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Providers from "./providers";
import { LANGUAGE_SETTINGS_COOKIE, UI_LANGUAGE_COOKIE } from "@/lib/i18n/settings";
import { getInitialLanguages } from "@/lib/i18n/initial-languages";

export const instant = false;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://learn-english-songs.vercel.app"),
  title: "LingoMix — Learn languages with real YouTube clips",
  description: "Interactive sprints, mistake review, and active vocabulary powered by short YouTube clips.",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png" }],
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "LingoMix — Learn languages with real YouTube clips",
    description: "Interactive sprints, mistake review, and active vocabulary powered by short YouTube clips.",
    type: "website",
    images: ["/og-image.jpg"],
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const countryCode = requestHeaders.get("x-vercel-ip-country")
    ?? requestHeaders.get("cf-ipcountry")
    ?? requestHeaders.get("x-country-code")
    ?? undefined;
  const initialSettings = getInitialLanguages({
    settingsCookie: cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value,
    uiLanguageCookie: cookieStore.get(UI_LANGUAGE_COOKIE)?.value,
    acceptLanguage: requestHeaders.get("accept-language") ?? undefined,
    countryCode,
  });
  const initialUiLanguage = initialSettings.uiLanguage;

  return (
    <html
      lang={initialUiLanguage}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Providers
          initialSettings={initialSettings}
          hasSavedSettings={Boolean(cookieStore.get(LANGUAGE_SETTINGS_COOKIE)?.value)}
          hasSavedUiLanguage={Boolean(cookieStore.get(UI_LANGUAGE_COOKIE)?.value)}
          countryCode={countryCode}
        >
          <Header />
          {children}
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
