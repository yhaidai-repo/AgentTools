import { loadItemPage as loadItemPageOf, loadResult as loadResultOf, type AgentResult, type ItemPage, type ResultKind } from "@powerloom/core";
import { getDb } from "./db";

// One item as its page shows it: the item with its uploads, runs and findings, its hand-off and its result sets.
export function loadItemPage(itemId: string): Promise<ItemPage | null> {
  return loadItemPageOf(getDb(), itemId);
}

// One result version's content, loaded only when it is shown; null when it is no longer stored.
export function loadResult(kind: ResultKind, id: string): Promise<AgentResult | null> {
  return loadResultOf(getDb(), kind, id);
}
