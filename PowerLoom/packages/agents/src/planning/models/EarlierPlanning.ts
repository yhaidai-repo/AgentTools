import type { StoredImplementationHandoff } from "./StoredImplementationHandoff";

// What an earlier run of a planning task already left for its work target: its plan, the plan review it handed off and
// the implementation tasks it handed off (each with the ids it waits for).
export interface EarlierPlanning {
  reviewIds: string[];
  implementations: StoredImplementationHandoff[];
}
