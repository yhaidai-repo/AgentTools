import { loadItemDetail as loadItemDetailOf, loadItemPage as loadItemPageOf, loadPbiDetail as loadPbiDetailOf, type PbiDetail } from "@powerloom/core";
import { getDb } from "./db";
import { getUsageStore } from "./usage";

export type { PbiDetail };

// Everything the PBI page shows (core, shared with the Flow app) with the web's database and usage store.
export function loadPbiDetail(adoId: number) {
  return loadPbiDetailOf(getDb(), getUsageStore(), adoId);
}

// One item with its uploads, its runs and its findings (core, shared with task.get) with the web's database.
export function loadItemDetail(itemId: string) {
  return loadItemDetailOf(getDb(), itemId);
}

// One item as its page shows it: the item with its uploads, runs and findings, its hand-off and its result sets.
export function loadItemPage(itemId: string) {
  return loadItemPageOf(getDb(), itemId);
}

export type ItemDetail = NonNullable<Awaited<ReturnType<typeof loadItemDetail>>>;
export type ItemRow = PbiDetail["items"][number];
