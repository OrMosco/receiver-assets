import { ChatAvatar } from "./chat-avatar";

export function ChatStatusLine({ label }: { label: string }) {
  return (
    <div className="flex items-start gap-3">
      <ChatAvatar />
      <p role="status" aria-live="polite" className="py-2 text-meta text-muted motion-safe:animate-pulse">{label}</p>
    </div>
  );
}
