// What happens to one column's values in the snapshot: `null` empties it, `constant` writes `value` into every row,
// `keep` copies it as it is and says why that is safe (`reason`).
export interface ScrubRule {
  column: string;
  mode: "null" | "constant" | "keep";
  value?: string;
  reason?: string;
}
