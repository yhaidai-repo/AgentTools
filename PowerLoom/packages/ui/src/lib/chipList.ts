import type { ChipRules } from "../models/ChipRules";
import type { ChipsAdded } from "../models/ChipsAdded";

// One typed or pasted text may hold several entries: commas, semicolons, spaces and new lines all separate them.
const ENTRY_SEPARATORS = /[\s,;]+/;

export function entriesOf(text: string): string[] {
  return text.split(ENTRY_SEPARATORS).filter((entry) => entry !== "");
}

// Adds every good entry once; the first bad one stays in the entry with its reason, so it can be corrected.
export function addChips(chips: string[], text: string, rules: ChipRules): ChipsAdded {
  const entries = entriesOf(text).map(rules.normalize);
  const bad = entries.filter((entry) => rules.problemOf(entry) !== null);
  const good = entries.filter((entry) => !bad.includes(entry));
  const added = [...new Set([...chips, ...good])];

  return { chips: added, rest: bad.join(" "), problem: bad.length > 0 ? rules.problemOf(bad[0]) : null };
}
