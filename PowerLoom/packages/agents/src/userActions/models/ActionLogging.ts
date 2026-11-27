import type { DataAccessLog } from "../../DataAccessLog";
import type { OutsideAccessContext } from "../../models/OutsideAccessContext";

/** Where a user action's calls are logged, and who they are logged as. */
export interface ActionLogging {
  log: DataAccessLog;
  access: OutsideAccessContext;
}
