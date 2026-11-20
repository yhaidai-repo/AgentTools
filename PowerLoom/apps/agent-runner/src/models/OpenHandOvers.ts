/** Of the hand-over task ids, those still being worked on (one query for all). */
export type OpenHandOvers = (ids: readonly string[]) => Promise<ReadonlySet<string>>;
