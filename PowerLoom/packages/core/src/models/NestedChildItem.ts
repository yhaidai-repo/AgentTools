import type { ChildItem } from "./ChildItem";

// A work item under a PBI at any depth, in the order a tree reads: `depth` is 0 for a direct child, 1 for its child, and so on.
export type NestedChildItem = ChildItem & { depth: number };
