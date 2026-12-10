import type { Metadata, Viewport } from "next";
import { Heebo } from "next/font/google";
import { Suspense } from "react";
import { AccountSync } from "@/components/account-sync";
import { SiteAnalytics } from "@/components/analytics";
import { SiteSidebar, SiteSidebarFallback } from "@/components/desktop-sidebar";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { siteChatEnabled } from "@/lib/site-chat/config";
import "./globals.css";

/* Variable fonts, so the whole weight axis ships and no static cut list is needed. */
const heebo = Heebo({
  subsets: ["hebrew", "latin", "latin-ext"],
  display: "swap",
  variable: "--font-heebo",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  applicationName: "כונס נדל״ן",
  title: {
    default: "כונס נדל״ן",
    template: "%s · כונס נדל״ן",
  },
  description:
    "מכרזי כונס נכסים פעילים: דירות, בתים, מגרשים ונכסים מסחריים, עם התראות לפי אזור.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Read on the server: the chat links in the header menu and sidebar show only while the chat is on.
  const chatEnabled = siteChatEnabled();
  return (
    <html
      lang="he"
      dir="rtl"
      className={`${heebo.variable} h-full antialiased`}
      style={{ backgroundColor: "#ffffff" }}
    >
      <body className="min-h-full bg-background font-sans text-foreground" style={{ backgroundColor: "#ffffff" }}>
        <SiteHeader chatEnabled={chatEnabled} />
        {/* From md the sidebar sits in the flow on the right and pushes the column. Phones never see it. */}
        <div className="flex">
          <Suspense fallback={<SiteSidebarFallback chatEnabled={chatEnabled} />}>
            <SiteSidebar chatEnabled={chatEnabled} />
          </Suspense>
          {/* The divider lives on the column, not the sidebar, so the w-16 rail is exactly px-2 + a w-12 row. */}
          <div className="flex min-h-page min-w-0 flex-1 flex-col md:border-s md:border-border">
            <main className="flex-1">{children}</main>
            <div className="mx-auto w-full max-w-350 px-4 sm:px-6">
              <SiteFooter />
            </div>
          </div>
        </div>
        {/* Vercel Web Analytics reads the route on the client; Suspense keeps it out of the static shell. */}
        <Suspense fallback={null}>
          <SiteAnalytics />
        </Suspense>
        <AccountSync />
      </body>
    </html>
  );
}
