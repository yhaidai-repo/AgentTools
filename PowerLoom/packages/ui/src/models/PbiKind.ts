import type { PBI_TYPES } from "@powerloom/core/src/pbiTypes";

/** What New PBI creates: a work item's type, where Task opens the agent task form. */
export type PbiKind = (typeof PBI_TYPES)[number];
