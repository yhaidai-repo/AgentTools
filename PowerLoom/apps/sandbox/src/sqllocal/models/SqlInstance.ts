import type { SqlInstanceName } from "./SqlInstanceName";

// A Local SQL Server container the service started, as the list shows it: no password.
export interface SqlInstance extends SqlInstanceName {
  /** The container's name, which resolves on the shared Docker network. */
  host: string;
  state: string;
  createdAt: string;
}
