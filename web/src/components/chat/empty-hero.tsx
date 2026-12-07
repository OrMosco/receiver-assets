import { Button } from "@/components/button";
import { BuildingIcon, CalendarCheckIcon, ChatIcon, CheckIcon, ClockIcon } from "@/components/icons";

export function EmptyHero({ title = "שאלו את הסוכן" }: { title?: string }) {
  return (
    <header className="mt-auto space-y-2 pt-10 text-center">
      <div className="space-y-4 rounded-2xl bg-linear-to-b from-tint/30 to-background pt-4">
        <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <ChatIcon className="size-8" />
        </span>
        <h1 className="text-h1 text-title">{title}</h1>
      </div>
      <p className="text-body text-muted">אפשר לשאול על נכסי הכינוס שמפורסמים באתר.</p>
    </header>
  );
}

const icons = [CalendarCheckIcon, BuildingIcon, CheckIcon, ClockIcon];

export function SuggestionPills({ items, busy, ask }: { items: readonly string[]; busy: boolean; ask: (text: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {items.map((question, index) => {
        const Icon = icons[index] ?? ChatIcon;
        return (
          <Button key={question} variant="secondary" disabled={busy} onClick={() => ask(question)}
            className="min-h-11 rounded-full border-border px-4 text-chip hover:bg-card">
            <Icon className="size-4" />{question}
          </Button>
        );
      })}
    </div>
  );
}
