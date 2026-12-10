"use client";

import { useChatHydrated, useConversationList } from "@/components/conversation-store";
import { chatEntryHref } from "@/lib/site-chat/resume";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { ChatHistorySection, NewChatButton, isModifiedClick, startNewChatNavigation } from "@/components/chat-history";
import { BellIcon, ChatIcon, HomeIcon, MapIcon, MenuIcon, PencilIcon } from "@/components/icons";
import { chatPath, currentConversationId, isChatPath } from "@/lib/site-chat/conversations";
import {
  DEFAULT_SIDEBAR_STATE,
  SIDEBAR_ITEMS,
  createSidebarStore,
  sidebarCurrent,
  type SidebarItemKey,
} from "@/lib/sidebar";

export const SIDEBAR_ID = "site-sidebar";

const sidebarStore = createSidebarStore(() => (typeof window === "undefined" ? null : window.localStorage));

function serverState() {
  return DEFAULT_SIDEBAR_STATE;
}

/** Shared by the header toggle and the sidebar, so neither needs a context provider. */
export function useSidebarExpanded(): boolean {
  return useSyncExternalStore(sidebarStore.subscribe, sidebarStore.get, serverState) === "expanded";
}

const iconClass = "h-5 w-5 shrink-0";

const icons: Record<SidebarItemKey, ReactNode> = {
  home: <HomeIcon className={iconClass} />,
  alerts: <BellIcon className={iconClass} />,
  map: <MapIcon className={iconClass} />,
  chat: <ChatIcon className={iconClass} />,
};

/**
 * Desktop hamburger. The header places it in the sidebar's icon column; it is the same w-12 square as a
 * rail row, so its icon center matches the rail icons in both states. The phone keeps its own menu.
 */
export function DesktopSidebarToggle() {
  const expanded = useSidebarExpanded();
  const label = expanded ? "כיווץ סרגל הצד" : "הרחבת סרגל הצד";
  return (
    <button
      type="button"
      aria-controls={SIDEBAR_ID}
      aria-expanded={expanded}
      aria-label={label}
      title={label}
      onClick={sidebarStore.toggle}
      className="pointer-events-auto inline-flex h-12 w-12 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-tint hover:text-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <MenuIcon />
    </button>
  );
}

export function SiteSidebar({ chatEnabled = false }: { chatEnabled?: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const hydrated = useChatHydrated();
  return <Sidebar pathname={hydrated ? pathname : null} search={hydrated ? search : ""} chatEnabled={chatEnabled} />;
}

export function SiteSidebarFallback({ chatEnabled = false }: { chatEnabled?: boolean }) {
  return <Sidebar pathname={null} search="" chatEnabled={chatEnabled} />;
}

/**
 * Desktop-only sidebar on the right. It sits in the page flow, so opening it pushes the content
 * instead of covering it. Collapsed it is an icon rail with tooltips; expanded it shows labels.
 */
function Sidebar({
  pathname,
  search,
  chatEnabled,
}: {
  pathname: string | null;
  search: string;
  chatEnabled: boolean;
}) {
  const expanded = useSidebarExpanded();
  const current = sidebarCurrent(pathname);
  const conversations = useConversationList();
  const onChat = isChatPath(pathname);
  const activeChatId = currentConversationId(search);
  const chatHref = onChat ? chatPath(activeChatId) : chatEntryHref(conversations);

  return (
    <aside
      id={SIDEBAR_ID}
      aria-label="סרגל צד"
      data-state={expanded ? "expanded" : "collapsed"}
      className={`hidden shrink-0 bg-background transition-all duration-200 ease-out md:block ${
        expanded ? "w-48" : "w-16"
      }`}
    >
      <nav aria-label="ניווט צדדי" className="sticky top-header flex h-page flex-col overflow-hidden px-2 py-4">
        <ul className="flex shrink-0 flex-col gap-1">
          {SIDEBAR_ITEMS.map((item) => (
            <li key={item.key}>
              <SidebarRow
                // While chat is off the row has no href, so it reads בקרוב as it did before.
                href={item.key === "chat" ? (chatEnabled ? chatHref : undefined) : item.href}
                label={item.label}
                icon={icons[item.key]}
                current={current === item.key}
                expanded={expanded}
              />
            </li>
          ))}
        </ul>
        {onChat && expanded ? (
          <>
            <div role="separator" className="my-3 border-t border-border" />
            <ChatHistorySection currentId={activeChatId} />
            <div className="mt-3 shrink-0 px-1">
              <NewChatButton />
            </div>
          </>
        ) : null}
        {onChat && !expanded ? (
          <NewChatRailLink />
        ) : null}
      </nav>
    </aside>
  );
}

function NewChatRailLink() {
  const router = useRouter();
  return (
    <Link
      href="/chat"
      aria-label="שיחה חדשה"
      title="שיחה חדשה"
      onClick={(event) => {
        if (isModifiedClick(event)) return;
        event.preventDefault();
        startNewChatNavigation(router);
      }}
      className="group relative mt-3 inline-flex h-12 w-12 items-center justify-center rounded-lg text-foreground hover:bg-tint hover:text-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <PencilIcon />
      <span className="sr-only">שיחה חדשה</span>
      <span
        aria-hidden
        className="pointer-events-none absolute start-full top-1/2 z-50 ms-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-title px-2 py-1 text-label text-primary-foreground opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        שיחה חדשה
      </span>
    </Link>
  );
}

const rowBase =
  "group relative flex h-12 items-center gap-3 rounded-lg text-button transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function SidebarRow({
  href,
  label,
  icon,
  current,
  expanded,
}: {
  href?: string;
  label: string;
  icon: ReactNode;
  current: boolean;
  expanded: boolean;
}) {
  // px-3.5 in a w-12 row puts the icon where the rail centers it, so it does not jump on toggle.
  const shape = expanded ? "w-full px-3.5" : "w-12 justify-center";
  const soon = !href;
  const tooltip = soon ? `${label} · בקרוב` : label;

  const content = (
    <>
      {icon}
      <span className={expanded ? "min-w-0 flex-1 truncate whitespace-nowrap" : "sr-only"}>
        {label}
        {soon && !expanded ? " (בקרוב)" : null}
      </span>
      {soon && expanded ? (
        <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-secondary px-2 text-micro font-medium text-foreground">
          בקרוב
        </span>
      ) : null}
      {expanded ? null : (
        <span
          aria-hidden
          className="pointer-events-none absolute start-full top-1/2 z-50 ms-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-title px-2 py-1 text-label text-primary-foreground opacity-0 shadow transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
        >
          {tooltip}
        </span>
      )}
    </>
  );

  if (soon) {
    return (
      <span
        role="link"
        aria-disabled="true"
        tabIndex={0}
        title={expanded ? undefined : tooltip}
        className={`${rowBase} ${shape} cursor-not-allowed text-muted`}
      >
        {content}
      </span>
    );
  }

  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      title={expanded ? undefined : label}
      className={`${rowBase} ${shape} ${current ? "bg-tint text-primary" : "text-foreground hover:bg-tint hover:text-title"}`}
    >
      {content}
    </Link>
  );
}
