import { canContinueInChat } from "@powerloom/core";
import { ContinueChat } from "@/components/ContinueChat";

export function ContinueItem({ item }: { item: { id: string; assignee: string; kind: string; status: string } }) {
  return canContinueInChat(item) ? <ContinueChat target={{ kind: "item", itemId: item.id }} /> : null;
}
