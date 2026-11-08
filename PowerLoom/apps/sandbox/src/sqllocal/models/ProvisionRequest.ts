import type { SqlInstanceName } from "./SqlInstanceName";

// A provision request: the instance, and the memory limit Settings has for it now (the service's own limit when the
// caller names none).
export interface ProvisionRequest {
  instance: SqlInstanceName;
  memoryMb: number | undefined;
}
