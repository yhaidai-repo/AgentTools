import type { SqlInstanceName } from "../../sqllocal/models/SqlInstanceName";
import type { SqlPortWish } from "../../sqllocal/models/SqlPortWish";

// A provision request: the instance, the memory limit to give it (the service's own when none is named) and the host port to publish.
export interface MongoProvisionRequest {
  instance: SqlInstanceName;
  memoryMb: number | undefined;
  port: SqlPortWish;
}
