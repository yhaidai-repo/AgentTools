import { canContinueInChat } from "@powerloom/core";
import { ContinueChat } from "@/components/ContinueChat";
import type { ItemRow } from "@/lib/pbiDetail";

export function ContinueItem({ item }: { item: ItemRow }) {
  return canContinueInChat(item) ? <ContinueChat target={{ kind: "item", itemId: item.id }} /> : null;
}
