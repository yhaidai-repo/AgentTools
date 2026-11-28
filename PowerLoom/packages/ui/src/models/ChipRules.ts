// How a chip field stores an entry and which entries it refuses.
export interface ChipRules {
  /** How an entry is stored, e.g. lower-cased. */
  normalize: (entry: string) => string;
  /** Why an entry can't be a chip, or null when it can. */
  problemOf: (entry: string) => string | null;
}
