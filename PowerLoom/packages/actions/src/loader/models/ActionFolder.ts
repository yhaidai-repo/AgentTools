export interface ActionFolder {
  name: string;
  path: string;
  /** Why this entry of `actions/` can't be read as an action, or null. */
  problem: string | null;
}
