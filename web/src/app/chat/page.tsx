import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SiteChat } from "@/components/site-chat";
import { siteChatEnabled } from "@/lib/site-chat/config";

import { isUuid } from "@/lib/validate";
import { toCard } from "@/lib/site-chat/inventory";
import { getRepository, readRequestData } from "@/lib/data";

export const metadata = { title: "שאלו את הסוכן" };

/** The flag is read at build time; a Preview needs a redeploy after SITE_CHAT_ENABLED changes. */
export default function ChatPage({ searchParams }: PageProps<"/chat">) {
  if (!siteChatEnabled()) notFound();
  return (
    <Suspense fallback={<ChatFallback />}>
      <ChatWithFocus searchParams={searchParams} />
    </Suspense>
  );
}

async function ChatWithFocus({ searchParams }: Pick<PageProps<"/chat">, "searchParams">) {
  const { property, c } = await searchParams;
  const id = Array.isArray(property) ? property[0] : property;
  const detail = !c && id && isUuid(id) ? await readRequestData(() => getRepository().getActiveProperty(id)) : null;
  return <SiteChat focus={detail ? toCard(detail) : null} />;
}

function ChatFallback() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col items-center justify-center px-4 py-10" dir="rtl">
      <p className="text-body text-muted">טוענים את הצ׳אט…</p>
    </div>
  );
}
