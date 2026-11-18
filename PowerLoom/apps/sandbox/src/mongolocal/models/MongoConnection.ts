import type { MongoInstance } from "./MongoInstance";

// How to sign in to an instance. Returned only by provision and by the connection route, never logged or stored.
export interface MongoConnection extends MongoInstance {
  port: number;
  user: string;
  password: string;
  /** The one-node replica set the server runs as, which multi-document transactions need. */
  replicaSet: string;
}
