import type { ChatCard } from "@/lib/site-chat/inventory";
import type { RuleAction } from "@/lib/site-chat/rules";

type Answer = { ids: readonly string[]; cards: readonly ChatCard[] };

export function subjectOf(lastAnswer: Answer | null, focus: ChatCard | null): ChatCard | null {
  if (lastAnswer) {
    if (lastAnswer.ids.length === 1) return lastAnswer.cards.find((card) => card.id === lastAnswer.ids[0]) ?? (focus?.id === lastAnswer.ids[0] ? focus : null);
    return null;
  }
  return focus;
}

export function contextIds(subject: ChatCard | null, dismissed: boolean, lastAnswerIds: readonly string[]): string[] {
  if (dismissed) return [];
  if (subject) return [subject.id];
  return lastAnswerIds.slice(0, 10);
}

/** A turn stays in property-scoped mode when exactly one active id is in context
 *  and the user is not starting a new inventory search. */
export function isPropertyScopedTurn(previousIds: readonly string[], action: RuleAction | null): boolean {
  if (previousIds.length !== 1) return false;
  return action?.kind !== "search";
}
