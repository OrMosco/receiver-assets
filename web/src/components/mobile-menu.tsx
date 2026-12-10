"use client";

import { useConversationList } from "@/components/conversation-store";
import { chatEntryHref } from "@/lib/site-chat/resume";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { buttonClass } from "@/components/button";
import { useFavoriteIds } from "@/components/favorite-store";
import { useSessionUser } from "@/components/use-session-user";
import { ChatHistorySection, ChatSearchField, NewChatButton } from "@/components/chat-history";
import {
  BellIcon,
  BuildingIcon,
  ChatIcon,
  ChevronIcon,
  ClockIcon,
  CloseIcon,
  HeartIcon,
  MenuIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/icons";
import { BrandLogo } from "@/components/brand-logo";
import { chatPath, currentConversationId } from "@/lib/site-chat/conversations";
import { menuCurrent } from "@/lib/menu";

const MD_QUERY = "(min-width: 48rem)";
const GUEST_NAME = "אורח";
/** No saved-search store yet. The row still shows a count, matching the favorites badge. */
const SAVED_SEARCH_COUNT = 0;

const iconClass = "h-5 w-5 shrink-0";

const rowClass =
  "flex min-h-12 items-center gap-3 rounded-md px-3 text-button focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function subscribeWide(onChange: () => void) {
  const media = window.matchMedia(MD_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function wideSnapshot() {
  return window.matchMedia(MD_QUERY).matches;
}

function wideServer() {
  return false;
}

function useWideScreen() {
  return useSyncExternalStore(subscribeWide, wideSnapshot, wideServer);
}

type Anchor = { top: number; right: number };

function measureAnchor(button: HTMLButtonElement): Anchor {
  const header = button.closest("header");
  const top = (header ?? button).getBoundingClientRect().bottom;
  const right = window.innerWidth - button.getBoundingClientRect().right;
  return { top, right };
}

/** Header menu. A full-screen drawer below md, and a card under the button from md up. */
export function SiteMobileMenu({ chatEnabled = false }: { chatEnabled?: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return <MobileMenu pathname={pathname} search={searchParams.toString()} chatEnabled={chatEnabled} />;
}

/** `chatEnabled` comes from the server (siteChatEnabled()); the chat row is left out while it is off. */
export function MobileMenu({
  pathname,
  search,
  chatEnabled = false,
}: {
  pathname: string | null;
  search: string;
  chatEnabled?: boolean;
}) {
  const wide = useWideScreen();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const location = `${pathname ?? ""}?${search}`;
  const [seenLocation, setSeenLocation] = useState(location);
  if (location !== seenLocation) {
    setSeenLocation(location);
    setOpen(false);
  }
  const [seenWide, setSeenWide] = useState(wide);
  if (wide !== seenWide) {
    setSeenWide(wide);
    if (wide) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  return (
    <div ref={rootRef} className="shrink-0 md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-label={open ? "סגירת התפריט" : "תפריט"}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={buttonClass("secondary", "w-9 px-0")}
      >
        <MenuIcon />
      </button>
      {open && !wide ? (
        <MenuDialog
          panelId={panelId}
          panelRef={panelRef}
          opener={buttonRef}
          pathname={pathname}
          search={search}
          chatEnabled={chatEnabled}
          onClose={close}
        />
      ) : null}
    </div>
  );
}

function MenuDialog({
  panelId,
  panelRef,
  opener,
  pathname,
  search,
  chatEnabled,
  onClose,
}: {
  panelId: string;
  panelRef: RefObject<HTMLDivElement | null>;
  opener: RefObject<HTMLButtonElement | null>;
  pathname: string | null;
  search: string;
  chatEnabled: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const portalRef = useRef<HTMLDivElement>(null);
  const wide = useWideScreen();
  const favoriteCount = useFavoriteIds().length;
  const user = useSessionUser();
  // Signed in: the part of the email before @. Signed out: the guest label.
  const displayName = user?.email ? user.email.split("@")[0] ?? GUEST_NAME : GUEST_NAME;
  const current = menuCurrent(pathname, search);
  const conversations = useConversationList();
  const onChat = current.chat;
  const activeChatId = currentConversationId(search);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatQuery, setChatQuery] = useState("");

  useLayoutEffect(() => {
    const button = opener.current;
    const panel = panelRef.current;
    if (!button || !panel) return;
    function place() {
      const currentButton = opener.current;
      const currentPanel = panelRef.current;
      if (!currentButton || !currentPanel) return;
      if (!wide) {
        currentPanel.style.top = "";
        currentPanel.style.right = "";
        currentPanel.style.maxHeight = "";
        return;
      }
      const next = measureAnchor(currentButton);
      currentPanel.style.top = `${next.top}px`;
      currentPanel.style.right = `${next.right}px`;
      currentPanel.style.maxHeight = `calc(100dvh - ${next.top}px - 0.5rem)`;
    }
    place();
    const header = button.closest("header");
    const observer = new ResizeObserver(place);
    if (header) observer.observe(header);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [opener, panelRef, wide]);

  useEffect(() => {
    const unlock = lockPageScroll();
    const release = inertOutside(portalRef.current);
    const button = opener.current;
    return () => {
      release();
      unlock();
      button?.focus();
    };
  }, [opener]);

  useEffect(() => {
    const dialog = panelRef.current;
    function focusable(): HTMLElement[] {
      if (!dialog) return [];
      return [...dialog.querySelectorAll<HTMLElement>("button, [href], input, select, textarea")].filter(
        (element) => !element.hasAttribute("disabled"),
      );
    }
    const closeButton = dialog?.querySelector<HTMLElement>("[data-menu-close]");
    (closeButton ?? focusable()[0])?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, panelRef]);

  const portalTarget = typeof document === "undefined" ? null : document.body;
  if (!portalTarget) return null;

  return createPortal(
    <div ref={portalRef} className="fixed inset-0 z-50">
      <div
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={
          wide
            ? "absolute z-50 mt-2 flex w-96 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-lg"
            : "fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground"
        }
      >
        <h2 id={titleId} className="sr-only">
          תפריט
        </h2>
        <div className={`shrink-0 ${wide ? "" : "pt-safe"}`}>
          <div className="flex h-16 items-center gap-2 px-4">
            <Link
              href="/"
              onClick={onClose}
              className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BrandLogo className="logo-h-9" />
            </Link>
            {onChat ? (
              <>
                <button
                  type="button"
                  aria-label={searchOpen ? "סגירת החיפוש" : "חיפוש שיחות"}
                  aria-expanded={searchOpen}
                  aria-controls={searchOpen ? "chat-history-search" : undefined}
                  title="חיפוש שיחות"
                  onClick={() => setSearchOpen((value) => {
                    if (value) setChatQuery("");
                    return !value;
                  })}
                  className={`${buttonClass("secondary", "ms-auto w-9 px-0")}`}
                >
                  <SearchIcon className="h-5 w-5" />
                </button>
                <Link
                  href={user ? "/account" : "/login"}
                  onClick={onClose}
                  aria-label="הגדרות"
                  title="הגדרות"
                  className={buttonClass("secondary", "w-9 px-0")}
                >
                  <SettingsIcon className="h-5 w-5" />
                </Link>
              </>
            ) : null}
            <button
              type="button"
              data-menu-close=""
              aria-label="סגירה"
              onClick={onClose}
              className={buttonClass("secondary", onChat ? "w-9 px-0" : "ms-auto w-9 px-0")}
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
          {onChat && searchOpen ? (
            <div className="px-4 pb-3">
              <ChatSearchField id="chat-history-search" value={chatQuery} onChange={setChatQuery} />
            </div>
          ) : null}
        </div>
        <div className={`flex min-h-0 flex-1 flex-col ${onChat ? "" : "overflow-y-auto"} ${wide ? "px-3 pb-4" : "px-3"} ${onChat || wide ? "" : "pb-sheet-safe"}`}>
          <div className={onChat ? "shrink-0" : ""}>
          <Link
            href={user ? "/account" : "/login"}
            onClick={onClose}
            className="flex items-center gap-3 rounded-lg px-3 py-4 hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-tint text-type-title text-title"
              aria-hidden
            >
              {displayName.slice(0, 1).toUpperCase()}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-type-title text-title" dir="auto">
                {displayName}
              </span>
              <span className="text-meta text-muted">{user ? "החשבון שלי" : "התחברות או הרשמה חינם"}</span>
            </span>
            <ChevronIcon className={`${iconClass} ms-auto rotate-180 text-muted`} />
          </Link>
          <ul className="flex flex-col">
            <MenuLink
              href="/?saved=1"
              current={current.favorites}
              label="מועדפים"
              icon={<HeartIcon className={iconClass} />}
              badge={<CountBadge count={favoriteCount} />}
              onClose={onClose}
            />
            <MenuLink
              href="/alerts"
              current={current.alerts}
              label="חיפושים ששמרתי"
              icon={<BellIcon className={iconClass} />}
              badge={<CountBadge count={SAVED_SEARCH_COUNT} />}
              onClose={onClose}
            />
          </ul>
          <div role="separator" className="my-3 border-t border-border" />
          <ul className="flex flex-col">
            <MenuLink
              href="/"
              current={current.assets}
              label="נכסים"
              icon={<BuildingIcon className={iconClass} />}
              onClose={onClose}
            />
            {chatEnabled ? (
              <MenuLink
                href={onChat ? chatPath(activeChatId) : chatEntryHref(conversations)}
                current={current.chat}
                label="צ'אט"
                icon={<ChatIcon className={iconClass} />}
                onClose={onClose}
              />
            ) : null}
            <SoonRow icon={<ClockIcon className={iconClass} />} label="היסטוריית התראות" />
            <MenuLink
              href={user ? "/account" : "/login"}
              current={false}
              label="הגדרות מעקב"
              icon={<SettingsIcon className={iconClass} />}
              onClose={onClose}
            />
          </ul>
          </div>
          {onChat ? (
            <>
              <div role="separator" className="my-3 shrink-0 border-t border-border" />
              <ChatHistorySection
                currentId={activeChatId}
                onNavigate={onClose}
                showSearch={false}
                query={chatQuery}
                onQuery={setChatQuery}
              />
              <div className={`shrink-0 border-t border-border px-3 pt-3 ${wide ? "pb-3" : "pb-sheet-safe"}`}>
                <NewChatButton onNavigate={onClose} />
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>,
    portalTarget,
  );
}

function MenuLink({
  href,
  current,
  label,
  icon,
  badge,
  onClose,
}: {
  href: string;
  current: boolean;
  label: string;
  icon: ReactNode;
  badge?: ReactNode;
  onClose: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={current ? "page" : undefined}
        onClick={onClose}
        className={`${rowClass} ${current ? "bg-tint text-title" : "text-foreground hover:bg-tint"}`}
      >
        {icon}
        <span className="min-w-0 flex-1">{label}</span>
        {badge}
      </Link>
    </li>
  );
}

function SoonRow({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <li>
      <div className={`${rowClass} text-muted`}>
        {icon}
        <span className="min-w-0">{label}</span>
        <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-secondary px-2 text-micro font-medium text-foreground">
          בקרוב
        </span>
      </div>
    </li>
  );
}

function CountBadge({ count }: { count: number }) {
  return (
    <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-tint px-1.5 text-badge text-title">
      {count}
    </span>
  );
}

function lockPageScroll(): () => void {
  const scrollY = window.scrollY;
  const { style } = document.body;
  const previous = {
    position: style.position,
    top: style.top,
    left: style.left,
    right: style.right,
    width: style.width,
    overflow: style.overflow,
  };
  style.position = "fixed";
  style.top = `-${scrollY}px`;
  style.left = "0";
  style.right = "0";
  style.width = "100%";
  style.overflow = "hidden";
  return () => {
    style.position = previous.position;
    style.top = previous.top;
    style.left = previous.left;
    style.right = previous.right;
    style.width = previous.width;
    style.overflow = previous.overflow;
    window.scrollTo(0, scrollY);
  };
}

function inertOutside(portal: HTMLElement | null): () => void {
  const touched: HTMLElement[] = [];
  for (const child of document.body.children) {
    if (!(child instanceof HTMLElement) || child === portal) continue;
    child.setAttribute("inert", "");
    child.setAttribute("aria-hidden", "true");
    touched.push(child);
  }
  return () => {
    for (const child of touched) {
      child.removeAttribute("inert");
      child.removeAttribute("aria-hidden");
    }
  };
}
