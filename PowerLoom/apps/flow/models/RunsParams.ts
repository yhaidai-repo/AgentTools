// The Runs page's address: its scope (a flow or an execution), the period, the agent and outcome pills, and the pager.
export interface RunsParams {
  flow?: string;
  execution?: string;
  range?: string;
  agent?: string;
  outcome?: string;
  page?: string;
  size?: string;
}
