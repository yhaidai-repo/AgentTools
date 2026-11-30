// Text another agent wrote, inside a block of an agent's first message (<execution-flow>, <execution-open-items>, <item>,
// <worker-result>, <coordination-record>): every "<" becomes "‹", so it can neither close its block nor open a tag of its own, whichever block
// or attribute it forges. Used by every renderer of such a block, so none escapes only its own tags.
export function escapeBlockText(text: string): string {
  return text.replace(/</g, "‹");
}
