import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SiteChat } from "@/components/site-chat";
import { siteChatEnabled } from "@/lib/site-chat/config";

export const metadata = { title: "שאלו את הסוכן" };

/** The flag is read at build time; a Preview needs a redeploy after SITE_CHAT_ENABLED changes. */
export default function ChatPage() {
  if (!siteChatEnabled()) notFound();
  return (
    <Suspense fallback={<ChatFallback />}>
      <SiteChat />
    </Suspense>
  );
}

function ChatFallback() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col items-center justify-center px-4 py-10" dir="rtl">
      <p className="text-body text-muted">טוענים את הצ׳אט…</p>
    </div>
  );
}
