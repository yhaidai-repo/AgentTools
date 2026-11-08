import type { SqlInstance } from "./SqlInstance";

// How to sign in to an instance. Returned only by provision and by the connection route, never logged or stored.
export interface SqlConnection extends SqlInstance {
  port: number;
  user: string;
  password: string;
}
