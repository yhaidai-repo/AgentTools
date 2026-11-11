import type { SqlInstance } from "./SqlInstance";

// The answer of publishing a host port: the instance as it is now, and what was done to it. No password.
export interface SqlPublication extends SqlInstance {
  /** false = the container already had the port and was left alone. */
  recreated: boolean;
  /** The port the container had before, null if it had none. */
  previousHostPort: number | null;
}
