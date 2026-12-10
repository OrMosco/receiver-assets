import { ChatIcon } from "@/components/icons";

export function ChatAvatar({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span aria-hidden="true" className={`mt-0.5 inline-flex ${size === "sm" ? "size-6" : "size-8"} shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground`}>
      <ChatIcon className="size-4" />
    </span>
  );
}
