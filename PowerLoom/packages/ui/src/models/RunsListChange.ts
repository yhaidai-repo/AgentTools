// What the runs list asks the app's address for: another outcome group, page or page size.
export interface RunsListChange {
  outcome: string;
  page?: number;
  size?: number;
}
