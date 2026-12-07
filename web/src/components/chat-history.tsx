"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { useConversationList, getConversationStore } from "@/components/conversation-store";
import { groupConversations } from "@/lib/site-chat/history-groups";
import { PencilIcon, SearchIcon, TrashIcon } from "@/components/icons";
import {
  chatPath,
  filterConversations,
  requestNewChat,
  type ConversationMeta,
} from "@/lib/site-chat/conversations";

const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-tint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const newChatClass =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-button font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function startNewChatNavigation(router: { push: (href: string) => void }, onNavigate?: () => void) {
  onNavigate?.();
  requestNewChat();
  router.push("/chat");
}

export function isModifiedClick(event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

export function NewChatButton({ onNavigate, className = "" }: { onNavigate?: () => void; className?: string }) {
  const router = useRouter();
  return (
    <Link
      href="/chat"
      onClick={(event) => {
        if (isModifiedClick(event)) return;
        event.preventDefault();
        startNewChatNavigation(router, onNavigate);
      }}
      className={`${newChatClass} ${className}`.trim()}
    >
      <PencilIcon className="size-5" />
      שיחה חדשה
    </Link>
  );
}

export function ChatSearchField({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
}) {
  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="חיפוש שיחות"
        aria-label="חיפוש שיחות"
        autoComplete="off"
        className="block w-full rounded-lg border border-input bg-surface py-2 ps-9 pe-3 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}

export function ChatHistoryList({
  currentId,
  query = "",
  onNavigate,
}: {
  currentId: string | null;
  query?: string;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const headingId = useId();
  const list = useConversationList();
  const visible = useMemo(() => filterConversations(list, query), [list, query]);
  const [pending, setPending] = useState<string | null>(null);

  function confirmDelete(item: ConversationMeta) {
    getConversationStore().remove(item.id);
    setPending(null);
    if (item.id === currentId) {
      onNavigate?.();
      router.push("/chat");
    }
  }

  if (visible.length === 0) {
    return (
      <p className="px-3 py-4 text-meta text-muted">
        {list.length === 0 ? "אין שיחות שמורות עדיין." : "לא נמצאו שיחות בשם הזה."}
      </p>
    );
  }

  return (
    <div className="flex flex-col">
      {groupConversations(visible).map((group) => (
        <section key={group.key} aria-labelledby={`${headingId}-${group.key}`}>
          <h3 id={`${headingId}-${group.key}`} className="px-3 pb-1 pt-3 text-label text-muted">{group.label}</h3>
          <ul aria-label={group.label} className="flex flex-col">
            {group.items.map((item) => {
              const current = item.id === currentId;
              const confirming = pending === item.id;
              return (
                <li key={item.id} className="relative">
                  {confirming ? (
                    <div className="flex min-h-12 items-center gap-2 rounded-md bg-surface px-3 py-2" role="group" aria-label={`מחיקת השיחה ${item.title}`}>
                      <p className="min-w-0 flex-1 truncate text-meta text-foreground">למחוק את השיחה?</p>
                      <button
                        type="button"
                        className="rounded-lg bg-primary px-3 py-1 text-meta text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => confirmDelete(item)}
                      >
                        מחיקה
                      </button>
                      <button
                        type="button"
                        className="rounded-lg px-3 py-1 text-meta text-foreground hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => setPending(null)}
                      >
                        ביטול
                      </button>
                    </div>
                  ) : (
                    <div className={`group flex min-h-12 items-center gap-1 rounded-md pe-1 ${current ? "bg-tint" : "hover:bg-tint"}`}>
                      <Link
                        href={chatPath(item.id)}
                        aria-current={current ? "page" : undefined}
                        onClick={onNavigate}
                        title={item.title}
                        className={`flex min-h-12 min-w-0 flex-1 items-center rounded-md px-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${current ? "text-title" : "text-foreground"}`}
                      >
                        <span className="truncate">{item.title}</span>
                      </Link>
                      <button
                        type="button"
                        aria-label={`מחיקת השיחה ${item.title}`}
                        title="מחיקה"
                        onClick={() => setPending(item.id)}
                        className={iconButton}
                      >
                        <TrashIcon className="size-4" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ChatHistorySection({
  currentId,
  onNavigate,
  showSearch = true,
  query,
  onQuery,
}: {
  currentId: string | null;
  onNavigate?: () => void;
  showSearch?: boolean;
  query?: string;
  onQuery?: (value: string) => void;
}) {
  const [internal, setInternal] = useState("");
  const value = query ?? internal;
  const setValue = onQuery ?? setInternal;
  return (
    <section aria-labelledby="chat-history-heading" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-1">
        <h2 id="chat-history-heading" className="text-meta font-medium text-muted">
          שיחות
        </h2>
      </div>
      {showSearch ? (
        <div className="px-3 pb-2">
          <ChatSearchField value={value} onChange={setValue} />
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ChatHistoryList currentId={currentId} query={value} onNavigate={onNavigate} />
      </div>
    </section>
  );
}
