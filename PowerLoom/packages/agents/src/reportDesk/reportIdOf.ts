import type { localItem } from "@powerloom/db";
import { z } from "zod";

const REPORT_TASK_DATA = z.object({ reportId: z.guid() });

/** The received report a problem-report task is about (the backend writes it as data.reportId when the flow receives the mail), or null. */
export function reportIdOf(task: Pick<typeof localItem.$inferSelect, "data">): string | null {
  return REPORT_TASK_DATA.safeParse(task.data).data?.reportId ?? null;
}
