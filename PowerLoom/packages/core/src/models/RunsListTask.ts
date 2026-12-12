import type { localItem } from "@powerloom/db";
import type { RerunnableItem } from "./RerunnableItem";

// The columns of a task that the runs list shows and its Continue checkbox decides on.
export type RunsListTask = RerunnableItem & Pick<typeof localItem.$inferSelect, "id" | "title" | "pbiId">;
