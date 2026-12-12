import type { localItem } from "@powerloom/db";

// An item as the pages list it: every column but its body, which its own page reads.
export type ItemRowWithoutBody = Omit<typeof localItem.$inferSelect, "body">;
