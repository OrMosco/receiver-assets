import { PropertyResultCard } from "@/components/chat/property-result-card";
import { visibleCards } from "@/lib/site-chat/cards";
import type { ChatCard } from "@/lib/site-chat/inventory";

export function ResultsBlock({ cards }: { cards: readonly ChatCard[] }) {
  const shown = visibleCards(cards);
  if (shown.length === 0) return null;
  return (
    <ul
      role="list"
      aria-label="נכסים מהתשובה"
      className="-mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"
    >
      {shown.map((card) => (
        <li key={card.id} className="w-64 shrink-0 snap-start sm:w-72">
          <PropertyResultCard card={card} />
        </li>
      ))}
    </ul>
  );
}
