import type { localItem } from "@powerloom/db";
import { extractUrls } from "./urls";

type ItemRow = typeof localItem.$inferSelect;

// The linked document a question asks for: stored by the refinement guard, or the only URL in older questions.
export function linkedUrlOf(item: ItemRow): string | null {
  const stored = (item.data as { url?: string } | null)?.url;
  const urls = extractUrls(item.body ?? "");

  return stored ?? (urls.length === 1 ? urls[0] : null);
}
