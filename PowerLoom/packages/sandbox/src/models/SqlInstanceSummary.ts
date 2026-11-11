// A Local SQL Server container the service started, as the list shows it: no password.
export interface SqlInstanceSummary {
  vault: string;
  name: string;
  host: string;
  state: string;
  createdAt: string;
  /** The port on this PC's loopback (127.0.0.1) that reaches the server; null = none published. */
  hostPort: number | null;
}
