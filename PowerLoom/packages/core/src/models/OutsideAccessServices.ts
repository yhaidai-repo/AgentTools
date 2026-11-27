import type { AccessRequest } from "./AccessRequest";
import type { DataAccessEntry } from "./DataAccessEntry";
import type { OutsideAccessContext } from "./OutsideAccessContext";
import type { OutsideResource } from "./OutsideResource";

// What every outside tool's wrapper needs: the log for each call, and the access requests for a denied one.
export interface OutsideAccessServices {
  log: { record(entry: DataAccessEntry): Promise<void> };
  requests: { request(context: OutsideAccessContext, resource: OutsideResource, tool: string, reason: string): Promise<AccessRequest> };
}
