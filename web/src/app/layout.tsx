import type { Metadata } from "next";
import { Assistant, Frank_Ruhl_Libre } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const assistant = Assistant({
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-assistant",
  display: "swap",
});

const frank = Frank_Ruhl_Libre({
  subsets: ["hebrew", "latin"],
  weight: ["500", "700"],
  variable: "--font-frank",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "נכסים בכינוס",
    template: "%s · נכסים בכינוס",
  },
  description:
    "מכרזי כונס נכסים פעילים: דירות, בתים, מגרשים ונכסים מסחריים, עם התראות לפי אזור.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={`${assistant.variable} ${frank.variable} h-full antialiased`}>
      <body className="min-h-full bg-paper font-sans text-ink">
        <SiteHeader />
        <div className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-xl flex-col px-4">
          <main className="flex-1 py-6">{children}</main>
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
