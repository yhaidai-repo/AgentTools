import type { SQL } from "drizzle-orm";

// Whose files read_attachment may open: the rows it matches, and how a miss names it (PBI-7, or a task id).
export interface AttachmentOwner {
  condition: SQL;
  name: string;
}
