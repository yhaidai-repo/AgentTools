import type { Tone } from "../models/Tone";

// The CSS class of a tone; plain has none.
export function toneClass(tone: Tone): string {
  return tone === "plain" ? "" : ` tone-${tone}`;
}
