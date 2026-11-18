// The Tasks page's address: its scope (a flow or an execution), the pills, the search, the period, the order and the pager.
export interface TasksParams {
  flow?: string;
  execution?: string;
  kind?: string;
  status?: string;
  pbi?: string;
  range?: string;
  /** The text the Tasks list is searched for. */
  q?: string;
  sort?: string;
  page?: string;
  size?: string;
}
