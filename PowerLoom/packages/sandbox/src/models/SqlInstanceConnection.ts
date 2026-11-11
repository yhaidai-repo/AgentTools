// How to sign in to a Local SQL Server container; returned only to the caller of provision and of get, never logged.
export interface SqlInstanceConnection {
  vault: string;
  name: string;
  host: string;
  port: number;
  user: string;
  password: string;
  state: string;
  /** The port on this PC's loopback (127.0.0.1) that reaches the server; null = none published. */
  hostPort: number | null;
}
