// The current sprint's days as YYYY-MM-DD; null when ADO's iteration has none.
export interface CurrentSprintDates {
  path: string;
  start: string | null;
  finish: string | null;
}
