import { canContinueInChat, type ItemPage } from "@powerloom/core";
import { ContinueChat } from "./ContinueChat";

// "Continue with <agent>" on a task's page, as in Management (user decision 2026-11-09).
export function ContinueTask({ item }: { item: ItemPage["detail"]["item"] }) {
  if (!canContinueInChat(item)) {
    return null;
  }

  return <ContinueChat target={{ kind: "item", itemId: item.id }} />;
}
