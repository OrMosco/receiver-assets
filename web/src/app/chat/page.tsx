import { notFound } from "next/navigation";
import { SiteChat } from "@/components/site-chat";
import { siteChatEnabled } from "@/lib/site-chat/config";

export const metadata = { title: "שאלו את הסוכן" };

/** The flag is read at build time; a Preview needs a redeploy after SITE_CHAT_ENABLED changes. */
export default function ChatPage() {
  if (!siteChatEnabled()) notFound();
  return <SiteChat />;
}
