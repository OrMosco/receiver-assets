import { ChatAvatar } from "./chat-avatar";

export function ChatStatusLine() {
  return (
    <div className="flex items-start gap-3" role="status" aria-label="מכינים תשובה">
      <ChatAvatar />
      <span className="flex items-center gap-1 py-3" aria-hidden="true">
        {[0, 150, 300].map((delay) => (
          <span key={delay} className="size-2 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
    </div>
  );
}
