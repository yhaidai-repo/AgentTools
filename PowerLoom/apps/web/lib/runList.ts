import { loadRunList as loadRunListOf, type RunListFilter, type RunsListPage, type RunsListRequest } from "@powerloom/core";
import { getDb } from "./db";
import { getUsageStore } from "./usage";

export type { RunsListPage };

// The Runs tab's rows (core's loadRunList with the web's database and usage store).
export function loadRunList(filter: RunListFilter, from: Date, vault: string, request: RunsListRequest): Promise<RunsListPage> {
  return loadRunListOf(getDb(), getUsageStore(), filter, from, vault, request);
}
