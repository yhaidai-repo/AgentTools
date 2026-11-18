import type { SqlInstanceName } from "../../sqllocal/models/SqlInstanceName";

// A Local Mongo container the service started, as the list shows it: no password.
export interface MongoInstance extends SqlInstanceName {
  /** The container's name, which resolves on the shared Docker network. */
  host: string;
  state: string;
  createdAt: string;
  /** The port on this PC's loopback (127.0.0.1) that reaches Mongo; null = none published. */
  hostPort: number | null;
}
