import type { ActionResult } from "@powerloom/ui";

export interface SavePart {
  label: string;
  /** Null when the part wasn't part of the form (it isn't shown), so nothing was saved for it. */
  result: ActionResult | null;
}

// One Save for a card made of parts: all went well, so the first part's own message stands; otherwise each failed part is named,
// and the result is not ok, so the card never claims a success it didn't have.
export function combinedSaveResult(parts: SavePart[], savedMessage: ActionResult): ActionResult {
  const failed = parts.filter((part) => part.result !== null && !part.result.ok);

  if (failed.length === 0) {
    return savedMessage;
  }

  const reasons = failed.map((part) => `${part.label} not saved: ${part.result!.message}`).join(" ");
  const hasSaved = parts.some((part) => part.result?.ok);

  return { ok: false, message: hasSaved ? `${reasons} The rest was saved.` : reasons };
}
