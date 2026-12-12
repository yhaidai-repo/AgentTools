// The outcome group, page and size the address asks for ("" = every outcome).
export interface RunsListRequest {
  outcome: string;
  page?: string;
  size?: string;
}
