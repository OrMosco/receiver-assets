"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useConversationList } from "@/components/conversation-store";
import { chatEntryHref } from "@/lib/site-chat/resume";

/** Same as <Link href="/chat">, but resumes the latest conversation once the client has read localStorage.
 *  Server render and first client render both produce "/chat" (useConversationList's server snapshot is empty), so there is no hydration mismatch. */
export function ChatEntryLink(props: Omit<ComponentProps<typeof Link>, "href">) {
  const list = useConversationList();
  return <Link {...props} href={chatEntryHref(list)} />;
}
