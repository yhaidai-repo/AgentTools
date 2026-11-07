/** The part of localStorage the workspace's preferences use. */
export type PrefsStorage = Pick<Storage, "getItem" | "setItem">;
