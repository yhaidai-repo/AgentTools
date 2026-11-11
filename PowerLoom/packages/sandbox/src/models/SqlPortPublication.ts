// What publishing a host port did to a Local SQL Server container. No password.
export interface SqlPortPublication {
  vault: string;
  name: string;
  host: string;
  state: string;
  /** The port on this PC's loopback (127.0.0.1) that reaches the server. */
  hostPort: number | null;
  /** false = the container had the port already and was left alone. */
  recreated: boolean;
  /** The port it had before, null if it had none. */
  previousHostPort: number | null;
}
