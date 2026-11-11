import type { SqlInstanceName } from "./SqlInstanceName";
import type { SqlPortWish } from "./SqlPortWish";

// A request to publish a host port on an existing instance.
export interface PublishRequest {
  instance: SqlInstanceName;
  port: SqlPortWish;
}
