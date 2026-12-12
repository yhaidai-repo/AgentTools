import type { RunOutcomeGroupCounts } from "./RunOutcomeGroupCounts";
import type { RunsListRow } from "./RunsListRow";

// One page of the Runs list, with the pills' counts and the page the address asked for, held to the pages there are.
export interface RunsListPage {
  rows: RunsListRow[];
  counts: RunOutcomeGroupCounts;
  total: number;
  page: number;
  size: number;
  pages: number;
}
