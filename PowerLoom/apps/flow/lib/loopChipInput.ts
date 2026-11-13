import { loopMaxOf } from "./loopChips";

/** What a typed text means for the chip: the number to keep (null while the text isn't one) and whether the field says so. */
export function chipInputOf(text: string): { max: number | null; invalid: boolean } {
  const max = loopMaxOf(text);

  return { max, invalid: max === null };
}

/** The number to put back when a key ends the edit: Escape gives back the one the edit began with; any other key none (null). */
export function chipKeyRevertsTo(key: string, startedWith: number): number | null {
  return key === "Escape" ? startedWith : null;
}
