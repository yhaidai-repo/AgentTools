import type { NumberChoice } from "../models/NumberChoice";

// The listed options and one for every other value, so a saved value outside the list isn't lost.
export function withUnlisted(listed: NumberChoice[], values: number[], labelOf: (value: number) => string): NumberChoice[] {
  const unlisted = [...new Set(values)].filter((value) => !listed.some((choice) => choice.value === value));

  return [...listed, ...unlisted.map((value) => ({ value, label: labelOf(value) }))];
}
