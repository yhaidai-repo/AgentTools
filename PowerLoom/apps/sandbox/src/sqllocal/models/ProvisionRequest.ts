import type { SqlInstanceName } from "./SqlInstanceName";
import type { SqlPortWish } from "./SqlPortWish";

// A provision request: the instance, the memory limit Settings has for it now (the service's own limit when the caller
// names none) and the host port to publish (one from the configured range when the caller names none).
export interface ProvisionRequest {
  instance: SqlInstanceName;
  memoryMb: number | undefined;
  port: SqlPortWish;
}
