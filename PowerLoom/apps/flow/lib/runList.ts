import { loadRunList as loadRunListOf, loadRunShares as loadRunSharesOf, type RunListFilter, type RunListRow } from "@powerloom/core";
import { getDb } from "./db";
import { getUsageStore } from "./usage";

export type { RunListRow };

// The Runs page's rows (core's loadRunList with Flow's database and usage store).
export function loadRunList(filter: RunListFilter, from: Date, vault: string): Promise<RunListRow[]> {
  return loadRunListOf(getDb(), getUsageStore(), filter, from, vault);
}

// Each run's share of the subscription windows it ran in.
export function loadRunShares() {
  return loadRunSharesOf(getUsageStore());
}
