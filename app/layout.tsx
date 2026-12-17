import type { Metadata } from "next";
import { Zen_Maru_Gothic, Yuji_Mai } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import ThemeScript from "@/components/ThemeScript";
import { SessionProvider } from "@/components/SessionProvider";
import { getAppUrl } from "@/lib/auth";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";

const zenMaruGothic = Zen_Maru_Gothic({
  variable: "--font-sans",
  subsets: ["latin"],
  // 300 is not used anywhere in the CSS; dropping it removes ~120 @font-face
  // rules (~90 KB of CSS) from every page load
  weight: ["400", "500", "700", "900"],
});

const yujiMai = Yuji_Mai({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  metadataBase: new URL(getAppUrl()),
  title: "Manga & Anime",
  description: "Browse manga and anime powered by AniList",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${zenMaruGothic.variable} ${yujiMai.variable} h-full antialiased`}
    >
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-full flex-col">
        <SessionProvider>
          <Navbar />
          {children}
        </SessionProvider>
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  );
}
