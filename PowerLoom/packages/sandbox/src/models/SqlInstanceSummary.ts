// A Local SQL Server container the service started, as the list shows it: no password.
export interface SqlInstanceSummary {
  vault: string;
  name: string;
  host: string;
  state: string;
  createdAt: string;
}
