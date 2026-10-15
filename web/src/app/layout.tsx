import type { Metadata } from "next";
import { Heebo } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const heebo = Heebo({
  subsets: ["hebrew", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-heebo",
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
    <html lang="he" dir="rtl" className={`${heebo.variable} h-full antialiased`}>
      <body className="min-h-full bg-background font-sans text-foreground">
        <SiteHeader />
        <div className="flex min-h-[calc(100vh-4rem)] flex-col">
          <main className="flex-1">{children}</main>
          <div className="mx-auto w-full max-w-[1400px] px-4 sm:px-6">
            <SiteFooter />
          </div>
        </div>
      </body>
    </html>
  );
}
