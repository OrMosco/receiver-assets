import Link from "next/link";
import { buttonClass } from "@/components/button";
import { ChatIcon } from "@/components/icons";

export function PropertyChatCta({ propertyId, title }: { propertyId: string; title: string }) {
  return (
    <div id="property-chat" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <Link
        href={`/chat?property=${propertyId}`}
        className={buttonClass("secondary", "min-h-11 w-full px-4")}
        aria-label={`שאלו את הסוכן על ${title}`}
      >
        <ChatIcon className="size-5" />
        שאלו את הסוכן על הנכס הזה
      </Link>
    </div>
  );
}
