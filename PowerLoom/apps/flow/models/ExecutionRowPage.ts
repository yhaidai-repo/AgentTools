import type { ExecutionRow } from "./ExecutionRow";

// One page of the Executions list, as the database returned it: the rows in order, and what the pager needs.
export interface ExecutionRowPage {
  rows: ExecutionRow[];
  /** The page shown (the requested one, held to the last). */
  page: number;
  size: number;
  pages: number;
  /** Executions across all pages. */
  total: number;
}
